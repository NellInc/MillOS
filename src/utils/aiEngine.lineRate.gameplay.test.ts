import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDecisionEffects } from './aiEngine';
import { useProductionStore } from '../stores/productionStore';
import type { AIDecision } from '../types';

vi.mock('./onDeviceOperator', () => ({ initializeOnDeviceOperator: () => () => {} }));

// The line rate is the player's (Settings slider, +/- keys). A load-balancing
// card trimmed it by 2% when accepted, and a healthy plant filed one after
// another (LS5); no card touches it now, an old one included.
// Working if no accepted card changes the rate, at any rate.
const card = (id: string): AIDecision =>
  ({ id, type: 'optimization', status: 'pending', machineId: 'rm-101' }) as AIDecision;

const acceptAt = (speed: number, id: string): number => {
  useProductionStore.setState({ productionSpeed: speed, aiDecisions: [] });
  applyDecisionEffects(card(id), 'accepted');
  return useProductionStore.getState().productionSpeed;
};

describe('accepting a card and the line rate', () => {
  afterEach(() => {
    useProductionStore.setState({ productionSpeed: 1, aiDecisions: [] });
  });

  it.each([2, 1, 0.56, 0.3, 0])('leaves a line at %s as it is', (rate) => {
    expect(acceptAt(rate, `plant-optimization-${rate}`)).toBe(rate);
    expect(acceptAt(rate, `strategic-${rate}`)).toBe(rate);
  });
});
