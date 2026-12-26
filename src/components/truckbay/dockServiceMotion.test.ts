import { describe, expect, it } from 'vitest';
import {
  DOCK_ARRIVING_SECONDS,
  DOCK_LEAVING_SECONDS,
  DOCK_PLATE_TIP,
  readDockMotion,
  restDockMotion,
  type DockMotion,
} from './dockServiceMotion';
import {
  createTruckController,
  stepTruckController,
  type TruckControllerState,
} from './truckController';

const STEP = 1 / 60;
interface Sample {
  readonly t: number;
  readonly state: TruckControllerState;
  readonly doorsOpen: boolean;
  readonly look: DockMotion;
}
const look = (state: TruckControllerState) => ({ ...readDockMotion(state, restDockMotion()) });

/** One whole stop at the dock on the real controller, from its brake to the moment it pulls out. */
const visit = (dock: 'shipping' | 'receiving'): Sample[] => {
  let state = createTruckController(dock, true, 'docked');
  const samples: Sample[] = [];
  for (let i = 0; i < 60 * 60; i += 1) {
    const next = stepTruckController(state, {
      deltaSeconds: STEP,
      arrivalReady: false,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    });
    state = next.state;
    samples.push({ t: (i + 1) * STEP, state, doorsOpen: next.pose.doorsOpen, look: look(state) });
    if (state.phase === 'pulling_out') return samples;
  }
  throw new Error('the truck never left');
};

describe.each(['shipping', 'receiving'] as const)('the %s dock over one truck', (dock) => {
  const samples = visit(dock);

  it('has its rolling door clear whenever the controller calls the doors open', () => {
    const open = samples.filter((sample) => sample.doorsOpen);
    expect(open.length).toBeGreaterThan(200);
    for (const sample of open) expect(sample.look.shutter, `at ${sample.t}`).toBeCloseTo(1, 6);
  });

  it('is shut, with the plate down and the lip hanging, before the truck moves', () => {
    expect(samples[0].look.shutter).toBe(0);
    const last = samples.filter((sample) => sample.state.phase === 'preparing_to_leave').at(-1)!;
    expect(last.look.shutter).toBeCloseTo(0, 6);
    expect(last.look.trailerDoors).toBeCloseTo(0, 6);
    expect(last.look.plateTip).toBeCloseTo(DOCK_PLATE_TIP.stowed, 6);
    expect(last.look.lip).toBeCloseTo(0, 6);
    expect(look(samples.at(-1)!.state)).toEqual(restDockMotion());
  });

  it('can be seen part open twice each way in a strip of one picture a second', () => {
    // Whatever moment within the second the strip starts at.
    for (let from = 0; from < 60; from += 6) {
      const strip = samples.filter((_, i) => i % 60 === from);
      const partOpen = (leaving: boolean) =>
        strip.filter(
          ({ look: at, state }) =>
            at.shutter > 0.05 &&
            at.shutter < 0.95 &&
            leaving ===
              (state.phase === 'preparing_to_leave' ||
                !['parking-brake', 'chocking', 'dock-locking', 'leveler-deploying'].includes(
                  state.servicePhase
                ))
        );
      expect(partOpen(false).length, `opening, from ${from}`).toBeGreaterThanOrEqual(2);
      expect(partOpen(true).length, `closing, from ${from}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('moves without a jump', () => {
    for (let i = 1; i < samples.length; i += 1) {
      const [a, b] = [samples[i - 1].look, samples[i].look];
      expect(Math.abs(b.shutter - a.shutter), `door at ${samples[i].t}`).toBeLessThan(0.02);
      expect(Math.abs(b.trailerDoors - a.trailerDoors)).toBeLessThan(0.03);
      expect(Math.abs(b.plateTip - a.plateTip), `plate at ${samples[i].t}`).toBeLessThan(0.05);
      expect(Math.abs(b.lip - a.lip), `lip at ${samples[i].t}`).toBeLessThan(0.12);
    }
  });

  it('raises the plate over the trailer floor before the lip goes out, and lies down on it', () => {
    for (const { look: at, t } of samples)
      if (at.lip > 0.3 && at.lip < 0.7) expect(at.plateTip, `at ${t}`).toBeGreaterThan(0.2);
    const loading = samples.filter(({ state }) => state.servicePhase === 'transfer');
    for (const sample of loading) {
      expect(sample.look.plateTip).toBeCloseTo(0, 6);
      expect(sample.look.lip).toBe(1);
    }
  });
});

it('answers only to the truck, so a stopped clock is a stopped door', () => {
  let state = createTruckController('shipping', true, 'docked');
  const step = (deltaSeconds: number) => {
    state = stepTruckController(state, {
      deltaSeconds,
      arrivalReady: false,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    }).state;
  };
  for (let i = 0; i < 130; i += 1) step(STEP);
  const before = look(state);
  expect(before.shutter).toBeGreaterThan(0.2);
  for (let i = 0; i < 600; i += 1) step(0);
  expect(look(state)).toEqual(before);
});

it('takes its two lengths from the controller, so the visit is as long as it was', () => {
  expect(DOCK_ARRIVING_SECONDS).toBeCloseTo(5.2);
  expect(DOCK_LEAVING_SECONDS).toBeCloseTo(5);
});
