import { expect, it } from 'vitest';
import {
  batchCreditKey,
  claimBatchCredit,
  compactBatchCreditKeys,
  retainCreditKeys,
} from './batchCredit';

const batch = {
  id: 'batch-1',
  materialType: 'flour' as const,
  producedKg: 1000,
  simulationTime: 20,
  sourceContributions: [],
};
const full = '["session","batch-1",20,"flour",1000,[]]';
const compact = 'b2|session|batch-1|20|flour|1000|0:w7k42t';

it('adopts the saved credit once even when the first delivery precedes the next save', () => {
  const ledger: Record<string, number> = { [full]: 300 };
  expect(claimBatchCredit(ledger, 'session', batch)).toBe(compact);
  expect(ledger).toEqual({ [compact]: 300 });
  ledger[compact] += 100;
  expect(claimBatchCredit(ledger, 'session', batch)).toBe(compact);
  expect(ledger).toEqual({ [compact]: 400 });
  expect(batchCreditKey('new-session', batch)).not.toBe(compact);
});

it('merges overlapping save formats by maximum credit and keeps listed batches outside the tail', () => {
  const history = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`past-${i}`, 50]));
  const ledger = compactBatchCreditKeys({ [compact]: 400, [full]: 300, ...history });
  const kept = retainCreditKeys(ledger, new Set([compact]));
  expect(kept[compact]).toBe(400);
  expect(Object.keys(kept)).toHaveLength(25);
  expect(kept['past-0']).toBeUndefined();
  expect(kept['past-1']).toBe(50);
});
