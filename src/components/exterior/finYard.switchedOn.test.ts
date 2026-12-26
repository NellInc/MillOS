// The finishing round of the yard (`finYard`): gatehouse, stock, blowers, the way in, sheds, pipes.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finYard,B9'));

const { PlotGeometry } = await import('../../utils/authoredPlotGeometry');
const { canonicalProcessMachines } = await import('../../simulation/materialTransport');
const { addPipeBridge } = await import('./pipeBridge');
const { PIPE_BRIDGE, PIPE_BRIDGE_SOLIDS } = await import('../../constants/pipeBridge');
const { SITE_LAYOUT } = await import('../../constants/siteLayout');
const { SPOUT_FAN, buildSpoutFan } = await import('../flow/spoutFan');
const { addSecurityOfficeWalls, addSmallOfficeWalls } = await import('./outbuildingWalls');
const { gatehouseGlass, gatehouseRoom } = await import('./gatehouse');
const { WHEEL_CHOCK_SPOTS, CHOCK_REACH, CHOCK_WAITS } = await import('../truckbay/wheelChocks');
const { lorryPlan, planPose } = await import('../truckbay/lorryVisitPlan');
const { SHIPPING_TASK_LIGHT, SHIPPING_TASK_HEAD_LOCAL } =
  await import('../truckbay/stagingTaskLighting');
const { stagedPalletSettle } = await import('../truckbay/stagedSettle');
const { STAGING_LAYOUT } = await import('../truckbay/palletStagingLayout');
const { COMMUTER_WALKWAY } = await import('../../constants/yardLifeLayout');

const boxOf = (draw: (g: InstanceType<typeof PlotGeometry>) => void) => {
  const g = new PlotGeometry();
  draw(g);
  return new THREE.Box3().setFromBufferAttribute(
    g.finish().getAttribute('position') as THREE.BufferAttribute
  );
};

describe('the pipes from the silos', () => {
  it('lie on the bridge from the wall to the silos', () => {
    const wheat = buildSpoutFan(canonicalProcessMachines()).routes.filter(
      ({ family }) => family === 'intake'
    );
    const { y, z, pitch } = SPOUT_FAN.intake;
    expect(PIPE_BRIDGE.middleZ).toBeCloseTo(z + (pitch * (wheat.length - 1)) / 2, 6);
    for (const { curve } of wheat)
      for (const p of curve.getSpacedPoints(400))
        if (p.x > PIPE_BRIDGE.from && p.x < PIPE_BRIDGE.to) {
          expect(p.y).toBeCloseTo(y, 3);
          expect(Math.abs(p.z - PIPE_BRIDGE.middleZ)).toBeLessThan(PIPE_BRIDGE.head);
        }
  });

  it('has its feet on the ground, inside what walkers are kept out of', () => {
    const g = new PlotGeometry();
    addPipeBridge(g);
    const at = g.finish().getAttribute('position');
    // All of it that is lower than a lorry; the brackets at both ends are higher.
    const low = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = 0; i < at.count; i++)
      if (point.fromBufferAttribute(at, i).y < 4.6) low.expandByPoint(point);
    expect(low.min.y).toBeCloseTo(0, 6);
    expect(PIPE_BRIDGE_SOLIDS).toHaveLength(4);
    for (const [key, side] of [
      ['minX', low.min.x],
      ['minZ', low.min.z],
    ] as const)
      expect(Math.min(...PIPE_BRIDGE_SOLIDS.map((s) => s[key]))).toBeCloseTo(side, 4);
    for (const [key, side] of [
      ['maxX', low.max.x],
      ['maxZ', low.max.z],
    ] as const)
      expect(Math.max(...PIPE_BRIDGE_SOLIDS.map((s) => s[key]))).toBeCloseTo(side, 4);
  });

  it('is carried at both ends: by the mill’s post, and by a bearer from one silo to the next', () => {
    const box = boxOf(addPipeBridge);
    const { silos } = SITE_LAYOUT.machines;
    const shell = SITE_LAYOUT.machineDimensions.silo[2] / 2;
    const beside = [box.min.z, box.max.z].map((z) =>
      Math.min(
        ...silos.map(({ position: [sx, , sz] }) => Math.abs(Math.hypot(61.7 - sx, z - sz) - shell))
      )
    );
    for (const gap of beside) expect(gap).toBeLessThan(0.15);
    expect(PIPE_BRIDGE.to).toBeGreaterThan(61.7);
  });
});

describe('the way in', () => {
  it('has no mast in the foot gate, and keeps the lamp on its bracket', () => {
    const [x, , z] = SHIPPING_TASK_LIGHT.mast;
    expect(z + 50).toBe(COMMUTER_WALKWAY[0][1]);
    expect(COMMUTER_WALKWAY[0][0] - x).toBeGreaterThan(0.75 + 1);
    expect(x - 0.15).toBeGreaterThan(25.9);
    expect(Math.hypot(SHIPPING_TASK_HEAD_LOCAL[0], SHIPPING_TASK_HEAD_LOCAL[2])).toBeCloseTo(
      0.5,
      6
    );
  });

  it('lays each chock against a tyre', () => {
    for (const spots of Object.values(WHEEL_CHOCK_SPOTS)) {
      expect(spots).toHaveLength(4);
      for (const { position, rotation } of spots) {
        // Its hollow face looks at the wheel: +z as made, -z turned round.
        const wheel = position[2] + Math.cos(rotation) * CHOCK_REACH;
        expect([3.3, 4.6, 10.52, 11.8].some((at) => Math.abs(at - wheel) < 0.03)).toBe(true);
      }
    }
  });

  it('lets a chock wait in sight beside the bay, clear of every lorry', () => {
    const pose = {} as Parameters<typeof planPose>[2];
    for (const dock of ['shipping', 'receiving'] as const) {
      const plan = lorryPlan(dock, true);
      for (const { position, rotation, waits } of WHEEL_CHOCK_SPOTS[dock]) {
        const x = position[0] + Math.cos(rotation) * waits;
        const z = position[2] + 50;
        expect(Math.abs(x)).toBeCloseTo(CHOCK_WAITS, 6);
        expect(Math.sign(x)).toBe(Math.sign(position[0]));
        for (let t = 60; t < 115; t += 0.1) {
          planPose(plan, t, pose);
          for (const [yaw, front, back] of [
            [pose.yaw, 5.05, 0.6],
            [pose.trailerYaw, 0.26, 11.76],
          ] as const) {
            const [dx, dz] = [x - pose.x, z - pose.z];
            const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
            const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
            const a = along - Math.max(-back, Math.min(front, along));
            const b = across - Math.max(-1.3, Math.min(1.3, across));
            expect(Math.hypot(a, b)).toBeGreaterThan(0.5);
          }
        }
      }
    }
  });

  it('sets no two neighbouring stacks down parallel', () => {
    const { columns, rows } = STAGING_LAYOUT;
    for (let i = 0; i < columns * rows; i++) {
      const own = stagedPalletSettle(i);
      expect(Math.abs(own.turn)).toBeLessThan(0.106);
      for (const next of [i % columns < columns - 1 ? i + 1 : -1, i + columns])
        if (next >= 0 && next < columns * rows)
          expect(Math.abs(stagedPalletSettle(next).turn - own.turn)).toBeGreaterThan(0.02);
    }
  });
});

describe('the buildings round it', () => {
  it('keeps what is on the sheds against their walls', () => {
    const office = boxOf(addSmallOfficeWalls);
    expect(office.min.x).toBeGreaterThan(-7.01 - 0.75);
    expect(office.min.z).toBeGreaterThan(-4.95 - 0.45);
    const hut = boxOf((g) => addSecurityOfficeWalls(g, new PlotGeometry()));
    expect(hut.min.x).toBeGreaterThan(-3 - 0.45);
    expect(hut.min.z).toBeGreaterThan(-2.5 - 0.75);
    for (const box of [office, hut]) expect(box.min.y).toBeGreaterThan(-0.02);
  });

  it('has a lit room behind the glass of the gatehouse', () => {
    const room = gatehouseRoom();
    const count = room.geometry.getAttribute('position').count;
    expect(room.day).toHaveLength(count * 3);
    expect(room.night).toHaveLength(count * 3);
    // From far off only walls, floor and ceiling are drawn: the first part of the index.
    expect(room.lining).toBeGreaterThan(1000);
    expect(room.lining).toBeLessThan(room.geometry.index!.count / 2);
    expect(gatehouseGlass().getAttribute('position').count).toBeGreaterThan(0);
  });
});
