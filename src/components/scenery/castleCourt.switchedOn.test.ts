import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,F5,F12,C8,C10'));
const nav = await import('../../utils/castleNavigation');
const { ARCADE, castleTerraceFloors, onCastleTerrace, TELESCOPE, TERRACE } =
  await import('../../constants/castleCourt');
const { atTelescope, TELESCOPE_FOV, telescopeFov } = await import('../../utils/telescopeView');
const { KEEPERS } = await import('../market/keepers');
const { walkingObstacleAt } = await import('../../utils/walkingObstacles');
const { GardenPlot } = await import('../garden/gardenPlot');
const { PlotGeometry } = await import('../../utils/authoredPlotGeometry');
const { addPortcullis } = await import('./castleCourtyard');
const { addBelvedere } = await import('./castleBelvedere');
const { takeCloth, CASTLE_CLOTH_MATERIAL } = await import('./castleCloth');

const EYE = 1.7;
const LEVEL = nav.castleWorldPosition(0, 3.2, 0)[1];
/** Walks straight at each place in turn; says where the walk ends, in the castle's units. */
function walk(places: readonly (readonly [number, number])[], stride = 0.15) {
  const [x0, , z0] = nav.castleWorldPosition(places[0][0], 3.2, places[0][1]);
  const p = { x: x0, y: nav.sampleWalkingGroundHeight(x0, z0, 128) + EYE, z: z0 };
  let least = p.y,
    most = p.y;
  for (const [lx, lz] of places.slice(1)) {
    const [x, , z] = nav.castleWorldPosition(lx, 3.2, lz);
    for (let i = 0; i < 400; i++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.02) break;
      const s = Math.min(stride, far) / far;
      nav.moveWalkingPosition(p, dx * s, dz * s, 128, true, EYE, () => false);
      least = Math.min(least, p.y);
      most = Math.max(most, p.y);
    }
  }
  return { at: nav.castleLocalPosition(p.x, p.z), least: least - EYE, most: most - EYE };
}

it('leads level from the head of the steps to the telescope, and back', () => {
  const there = walk([
    [7.2, 16.2],
    [10, 16.4],
    [12.3, 18.4],
  ]);
  expect(Math.hypot(there.at[0] - 12.3, there.at[1] - 18.4)).toBeLessThan(0.05);
  expect(there.least).toBeCloseTo(LEVEL, 3);
  expect(there.most).toBeCloseTo(LEVEL, 3);
  const back = walk([
    [12.3, 18.4],
    [10, 16.4],
    [7.2, 16.2],
    [7.2, 24],
  ]);
  expect(back.at[1]).toBeGreaterThan(23.9);
});

it('lets nobody over the balustrade or in through the wall below it', () => {
  for (const to of [
    [12.5, 24],
    [19, 17],
    [9.6, 22],
    [15, 22],
  ] as const) {
    const { at, least } = walk([[11, 17.2], to]);
    expect(onCastleTerrace(...at), String(to)).toBe(true);
    expect(least).toBeCloseTo(LEVEL, 3);
  }
  const below = walk([
    [12.5, 24],
    [12.5, 17],
  ]);
  expect(below.at[1]).toBeGreaterThan(TERRACE.maxZ + TERRACE.bastion.radius);
});

it('keeps the way through the court to the north terrace open, and level for a wheelchair', () => {
  const { at, least, most } = walk([
    [7.2, 15],
    [8.6, 6],
    [9.35, 0],
    [9.35, -5],
    [6.05, -8.8],
    [6.05, -13.4],
  ]);
  expect(at[1]).toBeLessThan(-13.3);
  expect(least).toBeCloseTo(LEVEL, 3);
  expect(most).toBeCloseTo(LEVEL, 3);
  // The painted wall and the fountain do stop a walker.
  expect(
    walk([
      [4.3, -10.9],
      [4.3, -14],
    ]).at[1]
  ).toBeGreaterThan(ARCADE.back);
  expect(
    walk([
      [6.05, 4],
      [6.05, -4],
    ]).at[1]
  ).toBeGreaterThan(-1);
});

it('gives the physics the floor the walk and the drawing have', () => {
  const b = new GardenPlot();
  addBelvedere(b);
  const mesh = new THREE.Mesh(b.finish());
  const ray = new THREE.Raycaster();
  for (const [x0, x1, z0, z1] of castleTerraceFloors()) {
    const [x, z] = [(x0 + x1) / 2 + 0.31, (z0 + z1) / 2];
    // The last strip lies under the balustrade.
    if (x > x1 || z > TERRACE.maxZ + 1.7) continue;
    expect(onCastleTerrace(x, z)).toBe(true);
    if (Math.hypot(x - TELESCOPE.x, z - TELESCOPE.z) < 0.7) continue;
    ray.set(new THREE.Vector3(x, 3.6, z), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(mesh)[0].point.y).toBeCloseTo(3.2, 1);
  }
});

it('stands the guide and every visitor on the court, clear of what is there and of each other', () => {
  const people = KEEPERS.filter(({ id }) => id.startsWith('castle-'));
  expect(people.length).toBeGreaterThan(4);
  people.forEach(({ id, at: [x, y, z] }, i) => {
    expect(y, id).toBeCloseTo(LEVEL, 3);
    expect(nav.castleBlocks(x, z, y, 0.24), id).toBe(false);
    expect(walkingObstacleAt(x, z, 0.24), id).toBeNull();
    for (const other of people.slice(i + 1))
      expect(Math.hypot(x - other.at[0], z - other.at[2]), `${id}, ${other.id}`).toBeGreaterThan(1);
  });
});

it('looks through the telescope from behind it only, with the mill and the river in the glass', () => {
  const from = (back: number, turn: number) => {
    const a = TELESCOPE.bearing;
    const [x, , z] = nav.castleWorldPosition(
      TELESCOPE.x - Math.sin(a) * back,
      3.2,
      TELESCOPE.z - Math.cos(a) * back
    );
    const [ox, , oz] = nav.castleWorldPosition(
      TELESCOPE.x - Math.sin(a) * back + Math.sin(a + turn),
      3.2,
      TELESCOPE.z - Math.cos(a) * back + Math.cos(a + turn)
    );
    return { active: true, x, z, yaw: Math.atan2(x - ox, z - oz) };
  };
  expect(atTelescope(from(0.6, 0), false)).toBe(true);
  expect(atTelescope({ ...from(0.6, 0), active: false }, true)).toBe(false);
  expect(atTelescope(from(0.6, Math.PI), true)).toBe(false);
  expect(atTelescope(from(2, 0), true)).toBe(false);
  // A small glance does not take the eye from the glass.
  expect(atTelescope(from(0.6, 0.7), false)).toBe(false);
  expect(atTelescope(from(0.6, 0.7), true)).toBe(true);
  // World metres: the mill's two ends and the river north of it (`siteLayout`). The lake is behind the knoll.
  for (const [x, z] of [
    [0, 0],
    [60, 0],
    [-50, 0],
    [30, -133],
  ]) {
    const [lx, lz] = nav.castleLocalPosition(x, z);
    const off = Math.atan2(lx - TELESCOPE.x, lz - TELESCOPE.z) - TELESCOPE.bearing;
    expect(Math.abs(off) * (180 / Math.PI)).toBeLessThan((TELESCOPE_FOV / 2) * 1.1);
  }
  expect(telescopeFov(75, 0)).toBeCloseTo(75, 6);
  expect(telescopeFov(75, 1)).toBeCloseTo(TELESCOPE_FOV, 6);
});

it('hangs no spike of the portcullis outside its arch, and leaves a tall way under it', () => {
  const b = new GardenPlot();
  addPortcullis(b);
  let lowest = Infinity;
  for (const part of b.parts) {
    part.computeBoundingBox();
    const { min, max } = part.boundingBox!;
    const middle = (min.x + max.x) / 2 - 7.2;
    if (min.y < 5) continue; // the grooves in the jambs
    lowest = Math.min(lowest, min.y);
    // A bar's middle line is inside the round of the arch at its foot, and it ends in the stone.
    expect(Math.hypot(middle, Math.max(0, min.y - 6))).toBeLessThan(1.86);
    expect(max.y).toBeLessThan(7.95);
  }
  expect(lowest).toBeGreaterThan(3.2 + 2.4 / 1.5 + 1);
});

it('takes banners, shields and their trim off the shining stone, and leaves the finials', () => {
  const [blue, gold] = ['#1d4f8a', '#d4a63a'];
  const b = new PlotGeometry();
  b.box([4, 4, 0.2], [0, 0, 0], '#dde3e6');
  b.box([1, 2, 0.04], [0, 0, 0.13], blue);
  b.box([1.1, 0.1, 0.05], [0, 1, 0.135], gold);
  b.add(new THREE.SphereGeometry(0.1).translate(0, 0.4, 0.2), gold);
  b.box([0.1, 0.1, 0.05], [1.6, 0, 0.13], gold);
  const cloth = takeCloth(b, blue, gold)!;
  // The hung field is cut up for its folds: only its light bends, its places stay.
  cloth.computeBoundingBox();
  const { min, max } = cloth.boundingBox!;
  expect([min.y, max.y, min.x, max.x].map((v) => +v.toFixed(3))).toEqual([-1, 1.05, -0.55, 0.55]);
  const normal = cloth.getAttribute('normal');
  let bent = 0;
  for (let i = 0; i < normal.count; i++) {
    const [x, y, z] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
    if (Math.abs(x) > 0.1 && z > 0.8) bent++;
  }
  expect(bent).toBeGreaterThan(50);
  expect(b.parts).toHaveLength(3);
  expect(CASTLE_CLOTH_MATERIAL.roughness).toBe(1);
  expect(takeCloth(b, blue, gold)).toBeNull();
});
