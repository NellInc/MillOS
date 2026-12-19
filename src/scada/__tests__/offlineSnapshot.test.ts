import { expect, it } from 'vitest';
import { SimulationAdapter } from '../adapters/SimulationAdapter';
import { offlineSnapshot, readOfflineSnapshot } from '../offlineSnapshot';
import { MILL_TAGS } from '../tagDatabase';
import type { TagValue } from '../types';

const time = 1_800_000_000_000;
const fixture: TagValue[] = [
  {
    tagId: 'PACKER_1.PT001.PV',
    value: 6.3,
    quality: 'UNCERTAIN',
    timestamp: time,
    sourceTimestamp: time - 100,
  },
  { tagId: 'QUALITY.ZS001.PV', value: false, quality: 'STALE', timestamp: time },
  { tagId: 'RM101.ST001.SP', value: 1200, quality: 'BAD', timestamp: time },
];

it('round-trips a real simulation frame without exposing control metadata', async () => {
  const adapter = new SimulationAdapter(MILL_TAGS);
  try {
    await adapter.connect();
    const readings = await adapter.readAllTags();
    const snapshot = offlineSnapshot('simulation', readings, time);
    const result = readOfflineSnapshot(JSON.stringify(snapshot));
    expect(result).toEqual(snapshot);
    expect(result.tags.filter((tag) => tag.sample)).toHaveLength(MILL_TAGS.length);
    expect(new Set(result.tags.map((tag) => tag.localAlias)).size).toBe(MILL_TAGS.length);
    expect(JSON.stringify(result)).not.toMatch(/nodeId|apiKey|accessMode|address/i);
  } finally {
    await adapter.disconnect();
  }
});

it('preserves timestamps, false, quality and explicit gaps in the read-only crosswalk', () => {
  const file = readOfflineSnapshot(JSON.stringify(offlineSnapshot('live', fixture, time)));
  const row = (id: string) => file.tags.find((tag) => tag.tagId === id);
  expect(file.source).toBe('live');
  expect(row('PACKER_1.PT001.PV')).toMatchObject({
    equipmentId: 'packer-0',
    localAlias: 'millos/packer-0/PACKER_1.PT001.PV',
    unit: 'bar',
    weihenstephanCategoryCandidate: 'Measured values',
    sample: { value: 6.3, quality: 'UNCERTAIN', timestamp: time, sourceTimestamp: time - 100 },
  });
  expect(row('QUALITY.ZS001.PV')).toMatchObject({
    weihenstephanCategoryCandidate: null,
    sample: { value: false, quality: 'STALE' },
  });
  expect(row('RM101.ST001.SP')).toMatchObject({
    weihenstephanCategoryCandidate: 'Parameters',
    sample: { quality: 'BAD' },
  });
  expect(row('OPERATIONS.FT001.PV')).toMatchObject({
    weihenstephanCategoryCandidate: 'Computed values',
    sample: null,
  });
});

it('rejects damaged identity, forged metadata, invalid samples and disconnected caches', () => {
  const file = offlineSnapshot('live', fixture, time);
  const row = file.tags.find((tag) => tag.tagId === fixture[0].tagId)!;
  const checkDamage = (patch: object) => {
    const tags = file.tags.map((tag) => (tag === row ? { ...row, ...patch } : tag));
    expect(() => readOfflineSnapshot(JSON.stringify({ ...file, tags }))).toThrow();
  };
  for (const key of [
    'tagId',
    'localAlias',
    'equipmentId',
    'unit',
    'weihenstephanCategoryCandidate',
    'nodeId',
  ])
    checkDamage({ [key]: 'invalid' });
  for (const patch of [
    { quality: 'UNKNOWN' },
    { timestamp: null },
    { sourceTimestamp: -1 },
    { value: '6.3' },
  ])
    checkDamage({ sample: { ...row.sample, ...patch } });
  expect(() => offlineSnapshot('disconnected', fixture, time)).toThrow();
  expect(() => offlineSnapshot('live', [...fixture, ...fixture], time)).toThrow();
  expect(() => offlineSnapshot('simulation', [{ ...fixture[0], value: NaN }], time)).toThrow();
});
