import { expect, it } from 'vitest';
import { flourAllocationTrial } from './flourAllocationTrial';

const stock = (id: string, availableKg: number) => ({
  id,
  availableKg,
  materialType: 'flour',
  disposition: 'released',
  qualityScore: 97,
});
const assay = {
  disposition: 'released' as const,
  proteinLevel: 13,
  particleSize: 130,
  damagedStarch: 7,
  ashContent: 0.54,
};
const trial: Parameters<typeof flourAllocationTrial>[0] = {
  customer: 'bread',
  requiredKg: 10000,
  minimumQuality: 95,
  minute: 100,
  dueAtMinute: 360,
  stock: [
    stock('a', 8500),
    stock('b', 4000),
    stock('no test', 100),
    { ...stock('bench', 50), awaitingTest: true },
    { ...stock('held', 150), disposition: 'hold' },
    { ...stock('grade', 250), qualityScore: 93 },
    stock('wrong', 300),
  ],
  tests: new Map([
    ['a', assay],
    ['b', assay],
    ['bench', assay],
    ['held', assay],
    ['grade', assay],
    ['wrong', { ...assay, damagedStarch: 12 }],
  ]),
  orders: [
    {
      id: 'prior',
      product: 'flour',
      remainingKg: 3000,
      minimumQuality: 95,
      priority: 'normal',
      dueAtMinute: 300,
    },
    {
      id: 'maize',
      product: 'semolina',
      remainingKg: 2000,
      minimumQuality: 90,
      priority: 'normal',
      dueAtMinute: 310,
    },
  ],
  activeOrderId: 'prior',
  dock: { capacityKg: 5000, nextTruckInMinutes: 20, cycleMinutes: 80, lineKgPerMinute: 100 },
  blocked: false,
};

it('protects existing flour and maize slots, splits tested surplus and conserves load genealogy', () => {
  const before = structuredClone(trial.stock);
  const result = flourAllocationTrial(trial);
  expect(result).toMatchObject({
    reservedKg: 3000,
    rejectedKg: 650,
    deliveredKg: 9500,
    stockShortKg: 500,
    releasedKg: 0,
  });
  expect(result.deliveries).toEqual([
    { atMinute: 280, kg: 5000, loads: [{ batchId: 'a', orderId: 'bread', kg: 5000 }] },
    {
      atMinute: 360,
      kg: 4500,
      loads: [
        { batchId: 'a', orderId: 'bread', kg: 500 },
        { batchId: 'b', orderId: 'bread', kg: 4000 },
      ],
    },
  ]);
  expect(trial.stock).toEqual(before);
});

it('distinguishes a missed slot from missing stock and releases all loads on hold', () => {
  expect(flourAllocationTrial({ ...trial, dueAtMinute: 359 })).toMatchObject({
    deliveredKg: 5000,
    releasedKg: 4500,
    shortageKg: 5000,
  });
  expect(flourAllocationTrial({ ...trial, blocked: true })).toMatchObject({
    deliveries: [],
    releasedKg: 9500,
    unavailable: true,
  });
  expect(
    flourAllocationTrial({ ...trial, orders: [], requiredKg: 5000, dueAtMinute: 120 })
  ).toMatchObject({ deliveredKg: 5000, shortageKg: 0 });
});
