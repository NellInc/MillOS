import { describe, expect, it } from 'vitest';
import type { WorkplaceMission, WorkplaceState } from '../types/workplace';
import {
  createWorkplace,
  restoreWorkplace,
  saveWorkplace,
  transitionWorkplace,
} from './bilateralWorkplace';
import { workplaceHolds, type HeldPlant } from './workplaceHolds';

const mission: WorkplaceMission = {
  orderId: 'order-002',
  customer: 'Community Polenta Kitchen',
  materialSessionId: 'session',
  startingShippedKg: 0,
  originalTargetKg: 4000,
  targetKg: 4000,
  observedShippedKg: 0,
  creditedKg: 0,
  manifestIds: [],
  evidence: 'current',
};
const FREE = { customer: null, programme: null, lineRate: null };
const plant = (change: Partial<HeldPlant> = {}): HeldPlant => ({
  orders: [
    { id: 'order-002', status: 'active' },
    { id: 'order-003', status: 'planned' },
  ],
  activeOrderId: 'order-002',
  ...change,
});
function season(): WorkplaceState {
  const result = transitionWorkplace(createWorkplace(), {
    type: 'startCampaign',
    args: ['toe-dip', 1, mission],
  });
  expect(result.changed, String(result.reason)).toBe(true);
  return result.state;
}
function trial(): WorkplaceState {
  const idle = createWorkplace();
  const result = transitionWorkplace(idle, {
    type: 'beginImprovement',
    args: ['team', idle.revision, mission, 'game'],
  });
  expect(result.changed, String(result.reason)).toBe(true);
  return result.state;
}
const at = (state: WorkplaceState, change: Partial<WorkplaceState>, shift = 0): WorkplaceState => ({
  ...state,
  ...change,
  campaign: state.campaign && { ...state.campaign, shift },
});

describe('a cooperative season', () => {
  it('holds nothing before it starts', () => {
    expect(workplaceHolds(createWorkplace(), plant())).toEqual(FREE);
  });

  it.each(['deliberating', 'active', 'review'] as const)(
    'holds the measured customer and nothing else while %s',
    (phase) => {
      expect(workplaceHolds(at(season(), { phase }), plant())).toEqual({
        ...FREE,
        customer: 'season',
      });
    }
  );

  it.each(['fulfilled', 'cancelled'])('lets the customer go once its order is %s', (status) => {
    const orders = [
      { id: 'order-002', status },
      { id: 'order-003', status: 'active' },
    ];
    // Also in the tick before the plant moves on to the next order.
    expect(workplaceHolds(season(), plant({ orders }))).toEqual(FREE);
    expect(workplaceHolds(season(), plant({ orders, activeOrderId: 'order-003' }))).toEqual(FREE);
  });

  it('holds the next order once a later shift is bound to it', () => {
    const state = season();
    state.campaign!.followOn = { ...mission, orderId: 'order-003' };
    const next = plant({
      orders: [
        { id: 'order-002', status: 'fulfilled' },
        { id: 'order-003', status: 'active' },
      ],
      activeOrderId: 'order-003',
    });
    expect(workplaceHolds(state, next).customer).toBe('season');
  });

  it('holds the order a resequenced shift put first, for that shift', () => {
    const state = season();
    state.campaign!.sequenced = { ...mission, orderId: 'order-003' };
    const put = plant({ activeOrderId: 'order-003' });
    expect(workplaceHolds(at(state, { phase: 'active' }), put).customer).toBe('season');
    expect(workplaceHolds(at(state, { phase: 'review' }), put).customer).toBeNull();
  });

  it('leaves an order it can no longer earn from to the player', () => {
    const state = season();
    state.campaign!.mission = { ...mission, evidence: 'quality-failed' };
    expect(workplaceHolds(state, plant())).toEqual(FREE);
  });

  it('holds nothing in its last review, unless that shift is only paused', () => {
    const last = at(season(), { phase: 'review', minute: 90 }, 2);
    expect(workplaceHolds(last, plant())).toEqual(FREE);
  });

  it('still holds the customer after a reload in the middle of it', () => {
    const saved = JSON.parse(JSON.stringify(saveWorkplace(season())));
    const restored = restoreWorkplace(saved);
    expect(restored.campaign?.mission?.orderId).toBe('order-002');
    expect(workplaceHolds(restored, plant())).toEqual({ ...FREE, customer: 'season' });
  });
});

describe('a handoff trial', () => {
  const HELD = { customer: 'trial', programme: 'trial', lineRate: 'trial' };

  it('holds what its forecast rests on until its shift is measured', () => {
    expect(workplaceHolds(trial(), plant())).toEqual(HELD);
    expect(workplaceHolds(at(trial(), { phase: 'active' }), plant())).toEqual(HELD);
  });

  it('lets go when its order is in, and in its review', () => {
    const orders = [{ id: 'order-002', status: 'fulfilled' }];
    expect(workplaceHolds(at(trial(), { phase: 'active' }), plant({ orders }))).toEqual(FREE);
    // Its shift is measured: the verdict still owed asks nothing of the plant.
    expect(workplaceHolds(at(trial(), { phase: 'review', minute: 90 }), plant())).toEqual(FREE);
  });

  // A workshop or pilot trial is an exercise the plant never measures (D-154): it held
  // the player's customer, programme and line rate for as long as it stood open.
  it.each(['workshop', 'pilot'] as const)('holds nothing of the plant in a %s', (mode) => {
    expect(workplaceHolds(at(trial(), { mode }), plant())).toEqual(FREE);
    expect(workplaceHolds(at(trial(), { mode, phase: 'active' }), plant())).toEqual(FREE);
  });
});

it('holds everything while a matched replay runs', () => {
  expect(workplaceHolds(season(), plant({ replaying: true }))).toEqual({
    customer: 'replay',
    programme: 'replay',
    lineRate: 'replay',
  });
});
