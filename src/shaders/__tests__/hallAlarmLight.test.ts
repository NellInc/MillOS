import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B11,B14,B15,B16,B22,B6lights'));
const alarm = await import('../hallAlarmLight');
const { SITE_LAYOUT } = await import('../../constants/siteLayout');
const { patchInteriorLightingPars } = await import('../interiorLighting');
const { beaconFittings, beaconTakenBy, dipFor, follow } =
  await import('../../components/environment/HallAlarm');
const { useGameSimulationStore, selectRestartPending } =
  await import('../../stores/gameSimulationStore');
const { useProductionStore } = await import('../../stores/productionStore');
const { mockMachines } = await import('../../test/fixtures/mockMachines');

const { BEACON_COUNT, HALL_BEACONS, HALL_DIP, alarmLightAt, beaconAt, beamsPerSecond } = alarm;
const UP = [0, 1, 0] as const;
const turns = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);

describe('the beams', () => {
  it('pass a place far more slowly than the three flashes a second that harm', () => {
    expect(beamsPerSecond()).toBeLessThan(1.5);
  });

  it('go over the floor by their machine and leave it between two passes', () => {
    for (const p of [
      [-22.5, 0, 33.4],
      [-8.5, 0, 33.4],
    ] as const) {
      const light = turns.map((turn) => alarmLightAt(p, UP, turn));
      expect(Math.max(...light)).toBeGreaterThan(0.045);
      expect(Math.min(...light)).toBeLessThan(Math.max(...light) * 0.35);
    }
  });

  it('end near the lamp they come from: walls, roof and the middle of the hall get none', () => {
    for (const [p, n] of [
      [
        [-39.8, 6, 20],
        [1, 0, 0],
      ],
      [
        [0, 8, -49.5],
        [0, 0, 1],
      ],
      [
        [-10, 20, 30],
        [0, -1, 0],
      ],
      [[-24, 0, 9], UP],
      [[20, 0, -30], UP],
    ] as const)
      for (const turn of turns) expect(alarmLightAt(p, n, turn)).toBe(0);
  });

  it('pass from one beacon to the next without a seam', () => {
    for (const row of [HALL_BEACONS.mills, HALL_BEACONS.packers]) {
      const middle = row.first[0] + row.pitch / 2;
      for (const y of [0, 3, row.first[1]])
        for (const turn of turns) {
          const z = row.first[2] + 1;
          const west = alarmLightAt([middle - 1e-4, y, z], UP, turn);
          expect(Math.abs(west - alarmLightAt([middle + 1e-4, y, z], UP, turn))).toBeLessThan(0.01);
        }
    }
  });

  it('do not shine through the machine they stand on', () => {
    for (const turn of turns) expect(alarmLightAt([-22.5, 0, 28.6], UP, turn)).toBeLessThan(0.002);
  });

  it('stand still and even for reduced motion', () => {
    const light = turns.map((turn) => alarmLightAt([-22.5, 0, 33.4], UP, turn, 1));
    expect(Math.max(...light) - Math.min(...light)).toBeLessThan(1e-9);
    expect(light[0]).toBeGreaterThan(0);
  });

  it('come one from each bank of mills and each packer, over head height', () => {
    const { rollerMills, packers } = SITE_LAYOUT.machines;
    expect(BEACON_COUNT).toBe(rollerMills.length + packers.length);
    [...rollerMills, ...packers].forEach(({ position }, i) => {
      const [x, y, z] = beaconAt(i);
      expect(Math.hypot(x - position[0], z - position[2])).toBeLessThan(1.8);
      expect(y).toBeGreaterThan(2.4);
    });
  });
});

describe('the work lights', () => {
  it('go down in a stop, come part way back when it is cleared, and all the way on the restart', () => {
    useProductionStore.getState().setMachines(mockMachines.map((machine) => ({ ...machine })));
    const game = () => useGameSimulationStore.getState();
    const dip = () => dipFor(game().emergencyActive, selectRestartPending(game()));
    expect(dip()).toBe(0);
    game().triggerEmergency('rm-102');
    expect(dip()).toBe(1);
    game().resolveEmergency();
    expect(dip()).toBeCloseTo(HALL_DIP.waiting / HALL_DIP.stopped);
    game().restartLine();
    expect(dip()).toBe(0);
  });

  it('ease there and arrive exactly, so normal running is exactly as it was', () => {
    let level = 1;
    for (let i = 0; i < 600; i++) level = follow(level, 0, 1 / 60, 1.6);
    expect(level).toBe(0);
  });
});

it('declares its uniform before anything reads it', () => {
  const source = patchInteriorLightingPars('');
  const declared = source.indexOf('uniform vec4 litAlarm;');
  expect(declared).toBeGreaterThan(0);
  expect(source.indexOf('litAlarm.z')).toBeGreaterThan(declared);
  expect(source.indexOf('float litBeacons(')).toBeGreaterThan(declared);
});

describe('a cutaway', () => {
  it('takes away the beacon of the mill or the packer it opens', () => {
    const { rollerMills, packers } = SITE_LAYOUT.machines;
    expect(beaconTakenBy(null)).toBe(-1);
    for (const { id, position } of [...rollerMills, ...packers]) {
      const taken = beaconTakenBy(id);
      const [x, , z] = beaconAt(taken);
      expect(Math.hypot(x - position[0], z - position[2]), id).toBeLessThan(2);
      const near = (geometry: ReturnType<typeof beaconFittings>) => {
        const at = geometry.getAttribute('position');
        let count = 0;
        for (let i = 0; i < at.count; i++)
          if (Math.hypot(at.getX(i) - x, at.getZ(i) - z) < 1) count++;
        return count;
      };
      expect(near(beaconFittings()), id).toBeGreaterThan(0);
      expect(near(beaconFittings(taken)), id).toBe(0);
    }
  });
});
