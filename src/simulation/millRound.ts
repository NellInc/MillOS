import { SITE_LAYOUT } from '../constants/siteLayout';

/**
 * The four roller mills as a round on foot sees them: which one to check,
 * the name its screen and tags carry, and which instruments pair on it. Pure:
 * no store, no clock, no chance.
 */
const units = SITE_LAYOUT.machines.rollerMills;

/** A roller mill as somewhere to walk to: its own screen, from the front. */
export type MillGoal = `mill:${string}`;
export const isMillGoal = (goal: string): goal is MillGoal => goal.startsWith('mill:');

/** The first of the mills, where a round goes when they are all alike. */
export const FIRST_MILL = units[0].id;

const known = (unit: string | undefined) => units.find(({ id }) => id === unit);

/** 'RM103' for 'rm-103', as its tags spell it. The first mill's for anything else. */
export const millTagName = (unit: string | undefined): string =>
  (known(unit)?.id ?? FIRST_MILL).replace('rm-', 'RM');

/** The roller mill an instrument belongs to; undefined for any other tag. */
export const millOfTag = (tagId: string): string | undefined =>
  units.find(({ id }) => tagId.startsWith(`${id.replace('rm-', 'RM')}.`))?.id;

/**
 * The instrument read beside this one on the same mill: motor current with
 * grain feed, and feed with current or bearing temperature. Undefined for any
 * other tag.
 */
export function pairedInstrument(tagId: string): string | undefined {
  const mill = millOfTag(tagId);
  if (!mill) return undefined;
  const name = millTagName(mill);
  switch (tagId.slice(name.length + 1)) {
    case 'FT001.PV':
      return `${name}.IT001.PV`;
    case 'IT001.PV':
    case 'TT001.PV':
      return `${name}.FT001.PV`;
    default:
      return undefined;
  }
}

/** The aisle in front of the mills, where each one's screen is read. */
export const MILL_FRONT_Z = 33;

/** Where a mill's screen is read; the first mill's is the marked mill floor. */
export function millStand(goal: MillGoal): readonly [number, number] {
  const unit = known(goal.slice('mill:'.length)) ?? units[0];
  return [unit.position[0], MILL_FRONT_Z];
}

/**
 * Where to go for a mill's screen. The first mill's is the walk's own marked
 * mill floor, which is also the answer when a walk names no mill.
 */
export const millGoal = (unit: string | undefined): MillGoal | 'hall' => {
  const id = known(unit)?.id ?? FIRST_MILL;
  return id === FIRST_MILL ? 'hall' : `mill:${id}`;
};

export interface MillCondition {
  readonly id: string;
  /** The wear the plant shows for it, in percent. */
  readonly wear?: number;
  /** The plant is already warning of its wear. */
  readonly warned: boolean;
}

/**
 * The mill that most needs checking: one with a wear warning before one
 * without, then the more worn, read as closely as its own card shows it (one
 * decimal). The first of the mills when they are alike.
 */
export function millToCheck(conditions: readonly MillCondition[]): string {
  let chosen = FIRST_MILL;
  let best = -1;
  for (const { id } of units) {
    const condition = conditions.find((candidate) => candidate.id === id);
    if (!condition) continue;
    const { wear, warned } = condition;
    const shown = Number.isFinite(wear) ? Math.max(0, Math.round(wear! * 10)) : 0;
    // Wear stops at 100%, so a warning outranks any wear without one.
    const need = shown + (warned ? 10_000 : 0);
    if (need > best) {
      best = need;
      chosen = id;
    }
  }
  return chosen;
}
