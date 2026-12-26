/**
 * When the connected or on-device model is asked for a new strategic plan.
 *
 * A plan answers the plant as it stood, so it is asked for again when one of
 * the plant's facts has changed, and otherwise on a slow heartbeat. Readings
 * that drift on their own (load, the metres of flour, a temperature inside its
 * band) are not facts here, or every request would look like news. Never more
 * often than STRATEGIC_INTERVAL_MS, which is what the hourly ceiling beside
 * each cloud model rests on.
 *
 * Pure: the engine loop (aiEngine.ts) gathers the facts and holds the clock.
 */
import type { MachineData } from '../types';

/** The least time between two requests. The one place this is written. */
export const STRATEGIC_INTERVAL_MS = 45_000;
/** With nothing changed, a plan is asked for again after this long. */
export const STRATEGIC_HEARTBEAT_MS = 15 * 60_000;
/** The most requests one hour can hold. */
export const STRATEGIC_CALLS_PER_HOUR = Math.floor(3_600_000 / STRATEGIC_INTERVAL_MS);
/** For copy that states the pace, in whole seconds. */
export const STRATEGIC_INTERVAL_SECONDS = STRATEGIC_INTERVAL_MS / 1000;

export interface StrategicFacts {
  shift: string;
  weather: string;
  emergency: boolean;
  drill: boolean;
  machines: readonly Pick<MachineData, 'id' | 'status' | 'metrics'>[];
  incidents: readonly { id: string; phase: string }[];
  orders: readonly { id: string; dueAtMinute: number }[];
  minute: number;
  programme: string | null;
  cards: readonly string[];
  /** The workplace shift's phase, cover and open objections; null outside one. */
  people: string | null;
  locale: string;
  /** Backend and connection: a model just connected has given no plan yet. */
  source: string;
}

/** The bands the rules layer reads: worn, worn out, too hot, shaking. */
function machineState({ id, status, metrics }: StrategicFacts['machines'][number]): string {
  const at = (value: unknown, limit: number) => typeof value === 'number' && value >= limit;
  const wear = at(metrics?.wear, 85) ? 'worn-out' : at(metrics?.wear, 65) ? 'worn' : '';
  const heat = at(metrics?.temperature, 80) ? 'hot' : '';
  const shake = at(metrics?.vibration, 4.5) ? 'shaking' : '';
  return [id, status, wear, heat, shake].join('/');
}

/** The plant's facts as one string: two equal strings are the same plant to a planner. */
export function strategicFingerprint(facts: StrategicFacts): string {
  return JSON.stringify([
    facts.source,
    facts.locale,
    facts.shift,
    facts.weather,
    facts.emergency,
    facts.drill,
    facts.machines.map(machineState).sort(),
    facts.incidents.map(({ id, phase }) => `${id}/${phase}`).sort(),
    facts.orders
      .map(({ id, dueAtMinute }) => `${id}/${facts.minute > dueAtMinute ? 'late' : 'open'}`)
      .sort(),
    facts.programme,
    [...facts.cards].sort(),
    facts.people,
  ]);
}

/**
 * Whether to ask now. `sinceAskedMs` is running time since the last request
 * (time with the clock held or the tab hidden does not count). A request that
 * failed counts as asked, so a refusing provider is not called every interval:
 * the next change asks again, or the heartbeat does.
 */
export function strategicRequestDue(
  sinceAskedMs: number,
  asked: string | null,
  current: () => string
): boolean {
  if (sinceAskedMs < STRATEGIC_INTERVAL_MS) return false;
  if (asked === null || sinceAskedMs >= STRATEGIC_HEARTBEAT_MS) return true;
  return current() !== asked;
}
