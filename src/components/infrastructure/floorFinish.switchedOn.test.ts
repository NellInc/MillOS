// The finishing round of the hall's floor (`finFloor`), and the tests of what it
// changes once more with it on.
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finFloor'));
await import('./hallDressingLayout.test');
await import('./hallSackPlan.test');
await import('../conveyors/sackArmMotion.test');
await import('../conveyors/palletLineMotion.test');
await import('../machines/MachineContactShadows.test');
await import('../machines/installedContacts.test');

const { armFenceSolids, ARM_FENCE } = await import('../../constants/armFence');
const { MILL_PALLET_LAYOUT } = await import('../../utils/millSack');
const { GUIDE, JOIN } = await import('../conveyors/beltGuides');
const { LINE_SACK, JOINING_SPUR_X, SLIP_ALONG, ...path } = await import('../conveyors/sackPath');
const motion = await import('../conveyors/sackArmMotion');
const { DISPATCH_ARM } = await import('../conveyors/sackLift');
const { hallDressingSolids } = await import('./hallDressingLayout');
const { PALLET_BAYS, TIDIED } = await import('./palletBays');
const { buildCageBars, buildWalkwayEdges, buildWalkwayLanes, buildWalkwayLanesRoundCage } =
  await import('./OptimizedFactoryInfrastructure');

describe('the slim belts', () => {
  it('keep every sack between their guides, and let it in where a spur joins', () => {
    const place = { x: 0, z: 0, heading: 0 };
    const lie = { along: 0, across: 0, yaw: 0 };
    const inside = GUIDE.from;
    const corners = [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    const out = new Set<string>();
    for (let slot = 0; slot < path.LINE_SLOTS; slot += 1) {
      const packer = path.packerOfSlot(slot);
      path.sackLie(slot, slot % 3, lie);
      for (let at = path.LINE_START; at < path.LINE_END - 0.2; at += 0.07) {
        if (!path.sackPlace(packer, at + lie.along, lie.across, place)) continue;
        const turn = place.heading + lie.yaw;
        for (const [a, b] of corners) {
          const [along, side] = [(a * LINE_SACK.length) / 2, (b * LINE_SACK.width) / 2];
          const x = place.x + along * Math.sin(turn) + side * Math.cos(turn);
          const z = place.z + along * Math.cos(turn) - side * Math.sin(turn);
          const joining = JOINING_SPUR_X.some((spur) => x > spur + JOIN[0] && x < spur + JOIN[1]);
          // The main belt's straight, then the transfer's, then the shipping run's.
          if (
            (z > -16 + inside && z < -15 && x < 29 && !joining) ||
            (z < -16 - inside && x < 29) ||
            (place.x > 29.99 && z > -15 && z < 37 && Math.abs(x - 30) > inside) ||
            (place.z > 37.99 && x < 29 && Math.abs(z - 38) > inside)
          )
            out.add(`slot ${slot} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
    }
    expect([...out].slice(0, 8)).toEqual([]);
    expect(SLIP_ALONG).toBeLessThan(0.2);
  });
});

describe('the bays on the packing floor', () => {
  const solids = hallDressingSolids().filter(({ onFloor }) => onFloor);

  it('hold their loads and their empties, with a way 10 m wide left between them', () => {
    for (const bay of PALLET_BAYS) {
      const held = solids.filter(
        ({ id, minX, maxX, minZ, maxZ }) =>
          /^(sacks|pallets)-/.test(id) &&
          maxX > bay.minX &&
          minX < bay.maxX &&
          maxZ > bay.minZ &&
          minZ < bay.maxZ
      );
      expect(held.length).toBeGreaterThan(4);
      for (const { id, minX, maxX, minZ, maxZ } of held) {
        expect(Math.min(minX - bay.minX, bay.maxX - maxX), id).toBeGreaterThan(0.05);
        expect(Math.min(minZ - bay.minZ, bay.maxZ - maxZ), id).toBeGreaterThan(0.05);
      }
    }
    const inTheWay = solids.filter(
      ({ minX, maxX, minZ, maxZ }) => maxX > -2.9 && minX < 7.4 && maxZ > -4 && minZ < 9
    );
    expect(inTheWay.map(({ id }) => id)).toEqual([]);
  });

  it('move each piece to a place of its own', () => {
    const moved = solids.filter(({ id }) => id in TIDIED);
    expect(moved).toHaveLength(Object.keys(TIDIED).length);
    for (const a of moved)
      for (const b of solids)
        if (a.id !== b.id)
          expect(
            a.maxX <= b.minX || a.minX >= b.maxX || a.maxZ <= b.minZ || a.minZ >= b.maxZ,
            `${a.id} in ${b.id}`
          ).toBe(true);
  });

  it('have sacks that lie pressed, every one at its own angle', () => {
    expect(new Set(MILL_PALLET_LAYOUT.map(({ rotationY }) => rotationY.toFixed(4))).size).toBe(
      MILL_PALLET_LAYOUT.length
    );
    for (const { press } of MILL_PALLET_LAYOUT)
      expect(press[0] * press[1] * press[2]).toBeCloseTo(1.068, 1);
  });
});

describe('the two arms', () => {
  it('close their tines before a pair is lifted and open them once it lies', () => {
    const pose = motion.createSackArmPose();
    const pallet = { x: -17.6, y: 0.06, z: 42, heading: Math.PI / 2 };
    let last = 1;
    for (let i = 0; i <= 6000; i += 1) {
      motion.sackArmPose(DISPATCH_ARM, pallet, i / 6000, 0, pose);
      expect(Math.abs(pose.open - last), `at ${i}`).toBeLessThan(0.08);
      last = pose.open;
      const share = (i / 1000) % 1;
      if (pose.held && share < 0.95) expect(pose.open, `at ${i}`).toBeLessThan(0.001);
      if (!pose.held && share < 0.4) expect(pose.open, `at ${i}`).toBeCloseTo(1, 6);
    }
  });

  it('work inside the fence, which leaves the walk and the lane along z 42 free', () => {
    const pose = motion.createSackArmPose();
    const pallet = { x: -17.6, y: 0.06, z: 42, heading: Math.PI / 2 };
    for (let i = 0; i <= 3000; i += 1) {
      motion.sackArmPose(DISPATCH_ARM, pallet, i / 3000, 0, pose);
      const { x, z } = pose.pair;
      expect(x).toBeGreaterThan(ARM_FENCE.westX + 0.6);
      expect(x).toBeLessThan(ARM_FENCE.eastX - 0.6);
      if (z < ARM_FENCE.southZ + 0.6) throw new Error(`the hand is through the fence at ${i}`);
    }
    for (const { id, maxZ } of armFenceSolids()) expect(maxZ, id).toBeLessThan(42 - 0.8);
  });

  it('have the walkway end at a bar before their fence and begin again behind it', () => {
    const lanes = buildWalkwayLanesRoundCage();
    expect(lanes).toHaveLength(buildWalkwayLanes().length + 1);
    const bars = buildCageBars();
    expect(bars).toHaveLength(2);
    const { westX, eastX, southZ, northZ } = ARM_FENCE;
    for (const { position, scale } of [...lanes, ...buildWalkwayEdges(lanes), ...bars]) {
      const clear =
        position[0] + scale[0] / 2 < westX ||
        position[0] - scale[0] / 2 > eastX ||
        position[2] + scale[2] / 2 < southZ ||
        position[2] - scale[2] / 2 > northZ;
      expect(clear, `paint at ${position}`).toBe(true);
    }
    // Each bar lies on the lane's own end, between its edge lines.
    for (const bar of bars)
      expect(
        lanes.some(
          ({ position, scale }) =>
            position[2] === bar.position[2] &&
            Math.abs(bar.position[0] - position[0]) + bar.scale[0] / 2 <= scale[0] / 2 + 1e-6
        )
      ).toBe(true);
  });
});
