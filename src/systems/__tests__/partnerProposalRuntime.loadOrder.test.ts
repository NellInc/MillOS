import { expect, it, vi } from 'vitest';

// workplaceStore imports `dockState` from the runtime and the runtime imports the store.
// On 25 December 2026 a subscription made while the runtime loaded kept the whole game from
// starting whenever the store came first, which is the order the real page uses.
it.each([
  ['the workplace store', () => import('../../stores/workplaceStore')],
  ['the campaign store', () => import('../../stores/operationsCampaignStore')],
  ['the breakdown store', () => import('../../stores/breakdownStore')],
  ['the proposal store', () => import('../../stores/partnerProposalStore')],
  ['the runtime', () => import('../partnerProposalRuntime')],
])('loads when %s is asked for first', async (_first, load) => {
  vi.resetModules();
  await expect(load()).resolves.toBeDefined();
});
