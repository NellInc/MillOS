import { describe, expect, it, vi } from 'vitest';
import { HistoryStore } from '../HistoryStore';

describe('HistoryStore CSV export', () => {
  it('writes each tag once when the caller repeats a tag id', async () => {
    const store = new HistoryStore();
    vi.spyOn(store, 'getMultipleTagHistory').mockResolvedValue({
      'RM101.SPEED': [
        { timestamp: 1, value: 10, quality: 'GOOD' },
        { timestamp: 2, value: 11, quality: 'GOOD' },
      ],
    });
    const csv = await store.exportToCSV(['RM101.SPEED', 'RM101.SPEED'], 0, 10);
    expect(csv.split('\n')).toEqual([
      'timestamp,tagId,value,quality',
      '1,RM101.SPEED,10,GOOD',
      '2,RM101.SPEED,11,GOOD',
    ]);
  });

  it('escapes commas and quotes in tag ids per RFC 4180', async () => {
    const store = new HistoryStore();
    vi.spyOn(store, 'getMultipleTagHistory').mockResolvedValue({
      'TAG,"1"': [{ timestamp: 5, value: 42, quality: 'GOOD' }],
    });
    const csv = await store.exportToCSV(['TAG,"1"'], 0, 10);
    expect(csv.split('\n')).toEqual(['timestamp,tagId,value,quality', '5,"TAG,""1""",42,GOOD']);
  });
});
