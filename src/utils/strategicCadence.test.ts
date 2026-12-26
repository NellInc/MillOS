import { describe, expect, it } from 'vitest';
import {
  STRATEGIC_CALLS_PER_HOUR,
  STRATEGIC_HEARTBEAT_MS,
  STRATEGIC_INTERVAL_MS,
  strategicFingerprint,
  strategicRequestDue,
  type StrategicFacts,
} from './strategicCadence';

const machine = (over: Record<string, number> = {}, status = 'running') =>
  ({
    id: 'rm-101',
    status,
    metrics: { rpm: 400, temperature: 50, vibration: 1.5, load: 70, wear: 20, ...over },
  }) as StrategicFacts['machines'][number];

const facts = (over: Partial<StrategicFacts> = {}): StrategicFacts => ({
  shift: 'morning',
  weather: 'clear',
  emergency: false,
  drill: false,
  machines: [machine()],
  incidents: [],
  orders: [{ id: 'order-1', dueAtMinute: 300 }],
  minute: 60,
  programme: 'programme-1',
  cards: [],
  people: null,
  locale: 'en',
  source: 'chatgpt:1',
  ...over,
});

describe('strategicFingerprint', () => {
  const base = strategicFingerprint(facts());

  it('ignores readings that drift inside their band, and the clock', () => {
    expect(
      strategicFingerprint(
        facts({
          machines: [machine({ load: 91, temperature: 61, vibration: 2.2, wear: 41 })],
          minute: 299,
        })
      )
    ).toBe(base);
  });

  it.each<[string, Partial<StrategicFacts>]>([
    ['a new incident', { incidents: [{ id: 'incident-1', phase: 'raised' }] }],
    ['a machine tripping', { machines: [machine({}, 'critical')] }],
    ['a machine wearing into warning', { machines: [machine({ wear: 66 })] }],
    ['a machine overheating', { machines: [machine({ temperature: 81 })] }],
    ['an order closing', { orders: [] }],
    ['an order falling late', { minute: 301 }],
    ['the next programme', { programme: 'programme-2' }],
    ['a card opening', { cards: ['proposal-1'] }],
    ['the shift changing', { shift: 'afternoon' }],
    ['the weather changing', { weather: 'storm' }],
    ['an emergency stop', { emergency: true }],
    ['a different model', { source: 'luna:2' }],
    ['the language changing', { locale: 'pt-BR' }],
  ])('sees %s', (_name, change) => {
    expect(strategicFingerprint(facts(change))).not.toBe(base);
  });

  it('does not depend on the order the lists arrive in', () => {
    const two = [
      { id: 'a', phase: 'raised' },
      { id: 'b', phase: 'raised' },
    ];
    expect(strategicFingerprint(facts({ incidents: two }))).toBe(
      strategicFingerprint(facts({ incidents: [...two].reverse() }))
    );
  });
});

describe('strategicRequestDue', () => {
  it('asks for the first plan once the interval has run', () => {
    expect(strategicRequestDue(STRATEGIC_INTERVAL_MS - 1, null, () => 'a')).toBe(false);
    expect(strategicRequestDue(STRATEGIC_INTERVAL_MS, null, () => 'a')).toBe(true);
  });

  it('asks again on a change, never sooner than the interval', () => {
    expect(strategicRequestDue(STRATEGIC_INTERVAL_MS - 1, 'a', () => 'b')).toBe(false);
    expect(strategicRequestDue(STRATEGIC_INTERVAL_MS, 'a', () => 'b')).toBe(true);
    expect(strategicRequestDue(STRATEGIC_INTERVAL_MS, 'a', () => 'a')).toBe(false);
  });

  it('asks on the heartbeat with nothing changed', () => {
    expect(strategicRequestDue(STRATEGIC_HEARTBEAT_MS - 1, 'a', () => 'a')).toBe(false);
    expect(strategicRequestDue(STRATEGIC_HEARTBEAT_MS, 'a', () => 'a')).toBe(true);
  });

  it('allows as many calls an hour as the interval does', () => {
    expect(STRATEGIC_CALLS_PER_HOUR * STRATEGIC_INTERVAL_MS).toBe(3_600_000);
  });
});
