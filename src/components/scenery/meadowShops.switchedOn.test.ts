import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F7,F10,C15'));
const { BAKERY, MEADOW_ROW, MEADOW_ROW_SOLIDS } = await import('../../constants/meadowWay');
const { MEADOW_YARD_SOLIDS } = await import('../../constants/meadowYards');
const { BAKERY_OVEN, BAKERY_ROOM, MEADOW_BAKERY_SOLIDS, SHOP_CASE, windowMiddle } =
  await import('../../constants/meadowBakery');
const { LOAF_PASSAGE } = await import('../../simulation/doorways');
const { meshPieces } = await import('../../test/meshPieces');
const { PlotGeometry } = await import('../../utils/authoredPlotGeometry');
const { walkingObstacleAt } = await import('../../utils/walkingObstacles');
const { bread } = await import('./breadShapes');
const { makeBakehouse } = await import('./meadowBakehouse');
const { meadowRow } = await import('./meadowRow');
const { windowGoods } = await import('./MeadowWindows');
const { shopPanes } = await import('./shopFronts');
const { cheese } = await import('./shopGoods');
const { paintShopWall, WALL_PIXELS } = await import('./shopWalls');

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };
const within = (list: readonly Box[], x: number, z: number, slack = 1e-4) =>
  list.some(
    (s) => x >= s.minX - slack && x <= s.maxX + slack && z >= s.minZ - slack && z <= s.maxZ + slack
  );
const finite = (g: THREE.BufferGeometry) => {
  for (const attr of Object.values(g.attributes))
    expect(attr.array.every(Number.isFinite)).toBe(true);
};
const solidMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

it('keeps the new shopfronts and their goods over the stalls that already stop a walker', () => {
  const b = new PlotGeometry();
  const row = [meadowRow(b), b.finish({ keepIndices: true }), windowGoods([0, 1, 2, 3])];
  const solids = [...MEADOW_ROW_SOLIDS, ...MEADOW_YARD_SOLIDS];
  for (const g of row) {
    finite(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) <= 2.1 && !within(solids, p.getX(i), p.getZ(i)))
        throw Error(`Nobody is stopped at ${p.getX(i)}, ${p.getY(i)}, ${p.getZ(i)}`);
    g.dispose();
  }
});

it('stops a walker at the oven, the tables and the flour, and leaves the rest of the floor', () => {
  const { geometry } = makeBakehouse();
  const p = geometry.attributes.position;
  const { doorWall, ovenWall, front, rear } = BAKERY_ROOM;
  const counter: Box = { minX: rear, maxX: BAKERY.counter, minZ: doorWall, maxZ: ovenWall };
  // What hangs flat on a wall is within a hand of it.
  const HAND = 0.13;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (y < 0.07 || y > 1.95 || x > front - 0.36) continue;
    if (z < doorWall + HAND || z > ovenWall - HAND) continue;
    if (!within([counter, ...MEADOW_BAKERY_SOLIDS], x, z, 0.02))
      throw Error(`Nobody is stopped at ${x}, ${y}, ${z}`);
  }
  for (const [x, z] of [
    [-4, (BAKERY.left + BAKERY.right) / 2],
    [-7, 151],
    [BAKERY.counter + 0.55, 151],
    [LOAF_PASSAGE.x, doorWall + 0.6],
  ])
    expect(walkingObstacleAt(x, z, 0.5)).toBeNull();
  expect(walkingObstacleAt(BAKERY_OVEN.middle, BAKERY_OVEN.face)?.id).toBe('meadow-bakery-oven');
  geometry.dispose();
});

it('shows the baker and the counter from the pavement, and no brick from inside', () => {
  const b = new PlotGeometry();
  const shell = meshPieces(meadowRow(b), solidMaterial);
  const trim = meshPieces(b.finish({ keepIndices: true }), solidMaterial);
  const all = [...shell, ...trim, ...meshPieces(makeBakehouse().geometry, solidMaterial)];
  const eye = new THREE.Vector3(-0.6, 1.65, windowMiddle(0));
  const ray = new THREE.Raycaster();
  const see = (from: THREE.Vector3, to: THREE.Vector3) => {
    ray.set(from, to.clone().sub(from).normalize());
    return ray.intersectObjects(all)[0];
  };
  // The baker's head, and the top of the counter before him.
  const head = new THREE.Vector3(BAKERY.counter - 1, 1.6, (BAKERY.left + BAKERY.end) / 2);
  expect(see(eye, head).distance).toBeGreaterThan(eye.distanceTo(head));
  const board = new THREE.Vector3(BAKERY.counter - 0.1, 0.86, 151.9);
  expect(see(eye, board).point.x).toBeLessThan(BAKERY.counter + 0.05);
  // From the middle of the floor, whichever way somebody looks up or across, brick is hidden.
  const middle = new THREE.Vector3(-6.4, 1.6, 150.9);
  const { doorWall } = BAKERY_ROOM;
  let looked = 0;
  for (let turn = 0; turn < 72; turn++)
    for (const up of [-0.2, 0, 0.12, 0.3, 0.6, 1.2, 3]) {
      const a = (turn * Math.PI) / 36;
      ray.set(middle, new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize());
      const hit = ray.intersectObjects(all)[0];
      // Out through the window or the door, or into the house next door.
      if (!hit || hit.point.z < doorWall - 0.2) continue;
      looked++;
      if (shell.includes(hit.object as THREE.Mesh) && hit.point.x < MEADOW_ROW.front - 0.01)
        throw Error(`Brick at ${hit.point.toArray().map((n) => n.toFixed(2))}`);
    }
  expect(looked).toBeGreaterThan(400);
});

it('still lifts only the loaf somebody buys off the board', () => {
  const { geometry, setLoaf } = makeBakehouse();
  const mesh = new THREE.Mesh(geometry, solidMaterial);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1);
  const top = (offset: number) => {
    ray.ray.origin.set(BAKERY.counter - 0.23, 1.35, (BAKERY.left + BAKERY.end) / 2 + offset);
    return ray.intersectObject(mesh)[0].point.y;
  };
  setLoaf(true);
  const neighbour = top(-0.28);
  // A bloomer is nine centimetres high (endSquare).
  expect(top(0.28)).toBeGreaterThan(0.9);
  setLoaf(false);
  expect(top(0.28)).toBeCloseTo(0.85, 5);
  expect(top(-0.28)).toBe(neighbour);
  geometry.dispose();
});

it('gives every shop its own wall, goods and glass', () => {
  const walls = [0, 1, 2, 3].map(paintShopWall);
  const { width, height } = WALL_PIXELS;
  for (const w of walls) expect(w).toHaveLength(width * height * 4);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < i; j++) {
      let apart = 0;
      for (let k = 0; k < walls[i].length; k += 4)
        apart += Math.abs(walls[i][k] - walls[j][k]) + Math.abs(walls[i][k + 1] - walls[j][k + 1]);
      expect(apart / (2 * width * height)).toBeGreaterThan(18);
    }
  for (const i of [0, 1, 2, 3]) {
    const g = windowGoods([i]);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(min.z).toBeGreaterThan(windowMiddle(i) - SHOP_CASE.half - 0.12);
    expect(max.z).toBeLessThan(windowMiddle(i) + SHOP_CASE.half + 0.12);
    // Lit by its own lamps, some of it well and some of it hardly.
    const uv = g.attributes.uv1;
    const light = Array.from({ length: uv.count }, (_, k) => uv.getX(k));
    expect(Math.max(...light) - Math.min(...light)).toBeGreaterThan(0.25);
    g.dispose();
  }
  const panes = shopPanes([0, 1, 2, 3]);
  finite(panes);
  expect(panes.attributes.color.itemSize).toBe(4);
  panes.dispose();
});

it('bakes round loaves and cuts a cheese to its rind', () => {
  for (const kind of ['bloomer', 'cob', 'tin', 'cottage', 'baguette', 'bun', 'plait'] as const) {
    const b = new PlotGeometry();
    bread(b, kind, [0, 0, 0], { seed: 3 });
    const g = b.finish({ keepIndices: true });
    finite(g);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeGreaterThan(-0.02);
    g.dispose();
  }
  const b = new PlotGeometry();
  cheese(b, [0, 0, 0], 0.2, 0.18, 0, 0.9);
  const g = b.finish({ keepIndices: true });
  const front = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  // Into the cut from the street: what is seen first is paste, never the inside of the far rind.
  for (const [y, z] of [
    [0.09, 0.03],
    [0.09, -0.03],
    [0.16, 0.05],
    [0.02, -0.05],
  ]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(1, y, z), new THREE.Vector3(-1, 0, 0));
    const hit = ray.intersectObject(front)[0];
    expect(hit.point.x).toBeGreaterThan(0);
  }
  g.dispose();
});
