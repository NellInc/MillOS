import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AlarmManager } from '../AlarmManager';
import { getTagById } from '../tagDatabase';

const tag = { ...getTagById('RM101.TT001.PV')!, alarmHi: 90, alarmHiHi: 95, deadband: 2 };
let manager: AlarmManager;
const sample = (value: number) =>
  manager.evaluate({ tagId: tag.id, value, timestamp: Date.now(), quality: 'GOOD' });

beforeEach(() => {
  vi.useFakeTimers();
  manager = new AlarmManager([tag]);
  vi.advanceTimersByTime(5001);
});
afterEach(() => {
  vi.useRealTimers();
});

it('counts each re-entry, even at identical times, and expires quiet windows independently', () => {
  for (let i = 0; i < 10; i++) {
    sample(91);
    sample(91);
    sample(60);
  }
  expect(manager.getAlarmReview()).toMatchObject({
    minute: 10,
    tenMinutes: 10,
    burst: true,
    flood: false,
    sources: [{ count: 10, chatter: true, standingSince: null }],
  });
  vi.advanceTimersByTime(1);
  sample(91);
  expect(manager.getActiveAlarms()).toHaveLength(1);
  expect(manager.getAlarmReview()).toMatchObject({
    minute: 11,
    flood: true,
    sources: [{ standingSince: Date.now() }],
  });
  vi.advanceTimersByTime(59_999);
  expect(manager.getAlarmReview()).toMatchObject({
    minute: 1,
    burst: false,
    flood: true,
    sources: [{ chatter: false }],
  });
  vi.advanceTimersByTime(540_000);
  expect(manager.getAlarmReview()).toMatchObject({ tenMinutes: 1, flood: false });
  vi.advanceTimersByTime(1);
  expect(manager.getAlarmReview()).toMatchObject({ tenMinutes: 0, sessionTotal: 11 });
});

it('ranks session sources across archive and ignores standing fallback, ACK and shelving', () => {
  sample(91);
  sample(97);
  sample(91);
  manager.acknowledge(tag.id + '-HI', 'test');
  sample(60);
  sample(91);
  manager.shelve(tag.id, 'test', 'maintenance', 60_000);
  sample(97);
  expect(manager.getAlarmReview()).toMatchObject({
    sessionTotal: 3,
    sources: [
      { type: 'HI', count: 2, chatter: false, standingSince: null },
      { type: 'HIHI', count: 1, standingSince: null },
    ],
  });
  manager.unsuppress(tag.id);
  manager.reset();
  expect(manager.getAlarmReview()).toMatchObject({ minute: 0, sessionTotal: 0, sources: [] });
});
