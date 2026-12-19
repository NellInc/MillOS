import { expect, it } from 'vitest';
import { feedAdvice, pairedScans, shiftOrderLine } from './walkShift';

it('checks the current against the feed in either instrument order', () => {
  const feed = 'RM101.FT001.PV',
    motor = 'RM101.IT001.PV';
  const scan = (value: number, unit = 'A') => ({
    timestamp: 123,
    value: 3,
    companion: { tagId: motor, value, unit },
  });
  const pair = pairedScans(scan(10), scan(12));
  expect(pairedScans(scan(10), scan(12, 'mA'))).toBeUndefined();
  expect(feedAdvice(feed, 4, 3, pair)).toContain('Less grain');
  expect(feedAdvice(motor, 10, 12, { tagId: feed, unit: 't/h', before: 4, after: 3 })).toBe(
    feedAdvice(feed, 4, 3, pair)
  );
  expect(feedAdvice(feed, 4, 4.001, pair)).toContain('steady feed');
  expect(feedAdvice(feed, 4, 0, pair)).toContain('reached zero');
  expect(feedAdvice(feed, 4, 3)).toBeUndefined();
});

it('distinguishes a measured intake from the current blend and gives sprouting precedence', () => {
  const brief = {
    id: 'order',
    customer: 'County School Meals',
    requiredKg: 100,
    shippedKg: 0,
    dueAtMinute: 200,
    minute: 100,
  };
  const intake = { id: 'lot', moisturePct: 14.5, proteinPct: 11.9, fallingNumberS: 225 };
  expect(shiftOrderLine(brief)).not.toContain('delivery');
  expect(shiftOrderLine({ ...brief, intake })).toContain('drying');
  expect(shiftOrderLine({ ...brief, intake: { ...intake, fallingNumberS: 224 } })).toContain(
    'Low falling number'
  );
  expect(shiftOrderLine({ ...brief, intake: { ...intake, moisturePct: 14 } })).toContain(
    'Sound wheat'
  );
});
