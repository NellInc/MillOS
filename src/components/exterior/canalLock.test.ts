import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CANAL_GATES,
  CANAL_LEVELS,
  CANAL_LOCK,
  CANAL_LOCK_ON,
  CANAL_NORTH,
  CANAL_SOUTH,
  CANAL_X,
  GATE_LEAF_LENGTH,
  LOCK_STEP_TREADS,
  canalEdgeX,
  canalLockBlocks,
  canalLockWalkingHeight,
  gateRecess,
} from '../../constants/canalLockLayout';
import {
  CANAL_HULL,
  createCanalVoyageSample,
  sampleCanalVoyage,
} from '../../simulation/canalVoyage';
import { canalMirrorGLSL } from '../../shaders/canalMirror';
import { CANAL_SAIL_GLSL } from '../../shaders/canalSail';
import {
  createLockedCanalStain,
  createLockedCanalWalls,
  createLockedCanalWater,
} from './canalLockStone';
import { createLockGates } from './canalLockGates';
import { createCanalLockLawns } from './canalLockLawn';
import { createCanalLockCraft, fitCraft } from './canalLockCraft';
import { BOAT_DOLLIES, BOAT_SHORE, FENDER_REACH, createCanalBoatRig } from './canalBoatRig';

const triangles = (g: THREE.BufferGeometry) =>
  (g.index?.count ?? g.getAttribute('position').count) / 3;
const vertex = (g: THREE.BufferGeometry, i: number) =>
  new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i);

describe('the working lock (E8)', () => {
  it('is there: people walk on its sides, and nobody walks into them from the grass', () => {
    expect(CANAL_LOCK_ON).toBe(true);
    expect(canalLockWalkingHeight(-140, 60)).toBe(CANAL_LEVELS.highCoping);
    expect(canalLockBlocks(-140, 60, 0)).toBe(true);
  });

  it('keeps the old water shader word for word, and gives the new one its boat', () => {
    const old = canalMirrorGLSL(1.05);
    expect(old).not.toMatch(/uBoat/);
    expect(old).toContain('float boat = abs(p.z - (15.00));');
    expect(old).toContain('vec2 delta = p.xz - vec2(-149.3955, 15.00);');
    const sail = canalMirrorGLSL(1.05, true);
    expect(sail).toContain('uniform vec4 uBoat;');
    expect(sail).not.toContain('-149.3955');
    expect(CANAL_SAIL_GLSL).not.toMatch(/undefined|NaN/);
  });

  it('packs every still mesh small enough to travel with others', () => {
    const craft = createCanalLockCraft();
    for (const g of [
      createLockedCanalWalls(),
      createLockedCanalStain(new THREE.Color('#333')),
      createLockGates().geometry,
      craft.body,
      craft.lens,
      createCanalLockLawns().turf,
      createCanalBoatRig().geometry,
    ]) {
      expect(g.getAttribute('position').count, g.name).toBeLessThanOrEqual(32767);
      expect(g.index?.count ?? 0, g.name).toBeLessThanOrEqual(24000);
      for (const v of g.getAttribute('position').array as Float32Array)
        if (!Number.isFinite(v)) throw new Error(`${g.name} has a corner nowhere`);
    }
    expect(triangles(craft.body)).toBeLessThan(9000);
  });

  it('meets the stone with every water, end to end', () => {
    const water = createLockedCanalWater();
    const position = water.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) + CANAL_X;
      const z = -5 - position.getY(i);
      expect(z).toBeGreaterThanOrEqual(CANAL_NORTH - 1e-3);
      expect(z).toBeLessThanOrEqual(CANAL_SOUTH + 1e-3);
      expect(x).toBeGreaterThanOrEqual(canalEdgeX(-1, z) - 0.36);
      expect(x).toBeLessThanOrEqual(canalEdgeX(1, z) + 0.36);
    }
    water.setLevel(0.7);
    const [first, end] = water.chamber;
    for (let i = 0; i < position.count; i++) {
      const y = position.getZ(i);
      if (i >= first && i < end) expect(y).toBeCloseTo(0.7);
      else
        expect([CANAL_LEVELS.low, CANAL_LEVELS.high].some((l) => Math.abs(l - y) < 1e-6)).toBe(
          true
        );
    }
  });

  it('shuts each pair of leaves on the mitre and folds them clear of the hull', () => {
    const gates = createLockGates();
    const bounds = (from: number, to: number) => {
      const box = new THREE.Box3();
      for (let i = from; i < to; i++) box.expandByPoint(vertex(gates.geometry, i));
      return box;
    };
    const total = gates.geometry.getAttribute('position').count;
    const half = total / 2;
    gates.pose(0, 0, 0, 0);
    // Below the walking board, so the beams are out of it.
    const inWater = (from: number, to: number) => {
      const box = new THREE.Box3();
      for (let i = from; i < to; i++) {
        const p = vertex(gates.geometry, i);
        if (p.y < CANAL_LEVELS.high) box.expandByPoint(p);
      }
      return box;
    };
    const shut = inWater(0, half);
    expect(shut.min.x).toBeLessThan(CANAL_X - CANAL_LOCK.chamberHalf);
    expect(shut.max.x).toBeGreaterThan(CANAL_X + CANAL_LOCK.chamberHalf);
    gates.pose(1, 1, 1, 1);
    const beam = Math.max(...CANAL_HULL.map(([, wide]) => wide));
    for (const [from, heel] of [
      [0, CANAL_GATES.heels[0]],
      [half, CANAL_GATES.heels[1]],
    ] as const) {
      for (let i = from; i < from + half; i++) {
        const p = vertex(gates.geometry, i);
        if (p.y > CANAL_LEVELS.highCoping + 0.05) continue;
        // Nothing a boat could touch reaches into its way.
        expect(Math.abs(p.x - CANAL_X)).toBeGreaterThan(beam + 0.3);
      }
      const [a, b] = gateRecess(heel);
      const open = inWater(from, from + half);
      expect(open.min.z).toBeGreaterThan(a - 0.02);
      expect(open.max.z).toBeLessThan(b + 0.02);
      expect(open.max.z - open.min.z).toBeGreaterThan(GATE_LEAF_LENGTH - 0.1);
    }
    const all = bounds(0, total);
    expect(gates.geometry.boundingBox!.containsBox(all)).toBe(true);
  });

  it('ties the ropes from the dollies to the eyes, and brings them aboard', () => {
    const rig = createCanalBoatRig();
    const near = (target: readonly number[], reach: number) => {
      const t = new THREE.Vector3(...(target as [number, number, number]));
      const p = rig.geometry.getAttribute('position');
      let best = Infinity;
      // The ropes only: the fenders hang after them.
      for (let i = 0; i < 400; i++) best = Math.min(best, vertex(rig.geometry, i).distanceTo(t));
      expect(p.count).toBeGreaterThan(400);
      return best < reach;
    };
    rig.pose({ lines: 0, mooring: 'wharf' });
    for (const at of [...BOAT_DOLLIES, ...BOAT_SHORE.wharf]) expect(near(at, 0.16)).toBe(true);
    rig.pose({ lines: 1, mooring: 'wharf' });
    for (const at of BOAT_SHORE.wharf) expect(near(at, 1)).toBe(false);
    rig.pose({ lines: 0, mooring: 'landing' });
    for (const at of BOAT_SHORE.landing) expect(near(at, 0.16)).toBe(true);
    // Coiled, no rope hangs outside the hull; fenders just clear the quay wall.
    rig.pose({ lines: 1, mooring: 'landing' });
    for (let i = 0; i < 400; i++) expect(Math.abs(vertex(rig.geometry, i).x)).toBeLessThan(1.2);
    const boat = sampleCanalVoyage(12, createCanalVoyageSample());
    expect(boat.x - FENDER_REACH).toBeGreaterThan(canalEdgeX(-1, boat.z));
    expect(boat.x - FENDER_REACH).toBeLessThan(canalEdgeX(-1, boat.z) + 0.06);
  });

  it('moves and drops furniture by its place, and leaves the rest alone', () => {
    const box = (x: number) => new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(x, 1.2, 50);
    const both = new THREE.BufferGeometry();
    const parts = [0, 5, 10].map((x) => box(x).toNonIndexed());
    for (const name of ['position', 'normal', 'uv'])
      both.setAttribute(
        name,
        new THREE.Float32BufferAttribute(
          parts.flatMap((g) => [...(g.getAttribute(name).array as Float32Array)]),
          name === 'uv' ? 2 : 3
        )
      );
    const out = fitCraft(both, [
      { x: [4, 6], y: [0, 2], z: [49, 51], move: null },
      { x: [9, 11], y: [0, 2], z: [49, 51], move: [0, 0.3, 0] },
    ]);
    expect(triangles(out)).toBe(24);
    expect(out.boundingBox!.min.x).toBeCloseTo(-0.1);
    expect(out.boundingBox!.max.y).toBeCloseTo(1.6);
  });
});

describe('walking at the lock, with E8 on', () => {
  type Nav = typeof import('../../utils/castleNavigation');
  type Layout = typeof import('../../constants/canalLockLayout');
  let nav: Nav;
  let layout: Layout;
  beforeAll(async () => {
    vi.resetModules();
    const terms = await import('../../runtime/visualTerms');
    await import('../../runtime/artSwitches');
    terms.setVisualTerm('artE8', 1);
    layout = await import('../../constants/canalLockLayout');
    nav = await import('../../utils/castleNavigation');
  }, 60000);
  const walk = (from: readonly [number, number], to: readonly [number, number]) => {
    const feet = nav.sampleWalkingGroundHeight(from[0], from[1], 200);
    const at = { x: from[0], y: feet + 1.7, z: from[1] };
    for (let i = 0; i < 400; i++) {
      const dx = to[0] - at.x;
      const dz = to[1] - at.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02) break;
      const s = Math.min(0.1, d) / d;
      nav.moveWalkingPosition(at, dx * s, dz * s, 200, true, 1.7, () => false);
    }
    return at;
  };
  const middle = 51.5;

  it('is on', () => expect(layout.CANAL_LOCK_ON).toBe(true));

  it('climbs both flights to the lockside', () => {
    for (const side of [-1, 1]) {
      const foot = LOCK_STEP_TREADS.filter((t) => t.side === side).at(-1)!;
      const start = side < 0 ? foot.minX - 0.8 : foot.maxX + 0.8;
      const at = walk([start, middle], [CANAL_X + side * 5.6, middle]);
      expect(at.x).toBeCloseTo(CANAL_X + side * 5.6, 1);
      expect(at.y - 1.7).toBeCloseTo(CANAL_LEVELS.highCoping, 2);
    }
  });

  it('keeps people out of the water, off the banks and out of the chamber', () => {
    for (const z of [-80, 0, 33, 57, 91]) {
      const at = walk([-134, z], [-145, z]);
      expect(at.x, `z ${z}`).toBeGreaterThan(CANAL_X + 6.4);
    }
    // The closed south head is as solid as the banks.
    for (const x of [-149, CANAL_X, -141])
      expect(walk([x, 112], [x, 95]).z, `x ${x}`).toBeGreaterThan(CANAL_SOUTH + 1);
    const lockside = walk([CANAL_X + 4.6, 58], [CANAL_X, 58]);
    expect(lockside.x).toBeGreaterThan(CANAL_X + CANAL_LOCK.chamberHalf + 0.1);
    expect(lockside.y - 1.7).toBeCloseTo(CANAL_LEVELS.highCoping, 2);
  });

  it('lets them over a shut gate and never over an open one', () => {
    layout.canalGateState.lower = 0;
    const heel = CANAL_GATES.heels[0];
    const lineAt = (across: number) =>
      heel + (CANAL_GATES.heelX - across) * (CANAL_GATES.point / CANAL_GATES.heelX) - 0.38;
    const cross = () => {
      const on = walk([CANAL_X + 4.4, heel - 1.7], [CANAL_X + 2.6, heel - 0.42]);
      const a = walk([on.x, on.z], [CANAL_X, lineAt(0)]);
      const feet = a.y - 1.7;
      if (Math.abs(a.x - CANAL_X) > 0.1) return { x: a.x, feet };
      const b = walk([a.x, a.z], [CANAL_X - 2.7, heel - 0.42]);
      return { x: b.x, feet };
    };
    const over = cross();
    expect(over.x).toBeLessThan(CANAL_X - 2.5);
    expect(over.feet).toBeCloseTo(CANAL_LEVELS.highCoping + 0.1, 2);
    layout.canalGateState.lower = 0.4;
    expect(cross().x).toBeGreaterThan(CANAL_X + 2);
    // Somebody already out there keeps a floor, and is walked off to the nearer side.
    expect(nav.sampleWalkingGroundHeight(CANAL_X + 0.6, lineAt(0.6), 200)).toBeCloseTo(1.45, 2);
    expect(layout.canalGateStepOff(CANAL_X + 0.6, lineAt(0.6), 1.45)).toBeGreaterThan(0);
    expect(layout.canalGateStepOff(CANAL_X - 0.6, lineAt(0.6), 1.45)).toBeLessThan(0);
    expect(layout.canalGateStepOff(CANAL_X + 4, lineAt(0.6), 1.35)).toBe(0);
    layout.canalGateState.lower = 0;
    expect(layout.canalGateStepOff(CANAL_X + 0.6, lineAt(0.6), 1.45)).toBe(0);
  });

  it('leaves the footbridge as it was', () => {
    const at = walk([-134, -50], [-156, -50]);
    expect(at.x).toBeLessThan(-155.5);
  });
});
