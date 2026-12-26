import { artTerm } from '../runtime/artSwitches';

/**
 * A WALK OF ONE'S OWN (C2).
 *
 * Everybody keeps the timetable's 1.25 m/s, so what differs is how: long and
 * upright, short and pressing on, rolling from the shoulders, or loose and
 * unhurried. The four are ways people are seen to walk, not ratings of anybody:
 * nothing reads them but the feet, the hips and the arms.
 */
export interface WalkStyle {
  readonly name: 'stroll' | 'hurry' | 'roll' | 'amble';
  /** One step at 1.25 m/s, m. */
  readonly step: number;
  /** From the middle to each foot, m. */
  readonly width: number;
  /** Each foot turned out, radians. */
  readonly toeOut: number;
  /** The hips over the standing leg, m, and their drop, radians. */
  readonly sway: number;
  readonly tilt: number;
  /** The shoulders against the hips, radians. */
  readonly roll: number;
  /** Rise and fall, m. */
  readonly bounce: number;
  /** Part of the full arm swing. */
  readonly arms: number;
  /** The whole body, forward, radians. */
  readonly lean: number;
  /** The foot they set off on when there is no turn: 1 left, -1 right. */
  readonly lead: 1 | -1;
}

type Shape = Omit<WalkStyle, 'lead'>;
const STROLL: Shape = {
  name: 'stroll',
  step: 0.7,
  width: 0.088,
  toeOut: 0.12,
  sway: 0.02,
  tilt: 0.03,
  roll: 0.02,
  bounce: 0.02,
  arms: 0.8,
  lean: -0.01,
};
const HURRY: Shape = {
  name: 'hurry',
  step: 0.61,
  width: 0.078,
  toeOut: 0.06,
  sway: 0.013,
  tilt: 0.024,
  roll: 0.012,
  bounce: 0.012,
  arms: 0.96,
  lean: 0.05,
};
const ROLL: Shape = {
  name: 'roll',
  step: 0.67,
  width: 0.108,
  toeOut: 0.17,
  sway: 0.034,
  tilt: 0.042,
  roll: 0.055,
  bounce: 0.016,
  arms: 0.72,
  lean: 0.012,
};
const AMBLE: Shape = {
  name: 'amble',
  step: 0.655,
  width: 0.095,
  toeOut: 0.21,
  sway: 0.024,
  tilt: 0.05,
  roll: 0.026,
  bounce: 0.014,
  arms: 0.5,
  lean: 0.0,
};
export const WALK_STYLES = { stroll: STROLL, hurry: HURRY, roll: ROLL, amble: AMBLE } as const;

/** The people a visitor meets first are cast; everybody else is dealt one. */
const CAST: Readonly<Record<string, keyof typeof WALK_STYLES>> = {
  'mill-supervisor': 'stroll',
  'mill-engineer': 'hurry',
  'mill-operator-west': 'roll',
  'mill-operator-east': 'amble',
  'mill-quality': 'hurry',
  'mill-packer': 'roll',
  'mill-packing-quiet': 'amble',
  'village-baker': 'roll',
  'village-shopkeeper': 'hurry',
  'village-gardener': 'amble',
  'village-neighbour': 'stroll',
  'village-courier': 'hurry',
  'village-hall-officer': 'stroll',
  'mill-west-relief': 'amble',
  'mill-west-round': 'stroll',
  'meadow-bread': 'hurry',
  'meadow-fruit': 'stroll',
};

/** A steady number from 0 to 1 for a person and a purpose. */
function dealt(id: string, purpose: string): number {
  let hash = 2166136261;
  for (const letter of `${purpose}:${id}`) {
    hash ^= letter.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 13;
  return (Math.imul(hash, 0x5bd1e995) >>> 0) / 4294967296;
}

/**
 * Neighbours out and about (endLife, `villageLife.ts`). They only ever pass at a
 * distance, where half a swing reads as none: theirs is as wide as the engineer's.
 */
const ABOUT = /^(about|wait)-/;

const known = new Map<string, WalkStyle>();
/** This person's walk: the same one every day, and nobody else's exactly. */
export function walkStyleOf(id: string): WalkStyle {
  let style = known.get(id);
  if (!style) {
    const names = Object.keys(WALK_STYLES) as (keyof typeof WALK_STYLES)[];
    const shape =
      WALK_STYLES[CAST[id] ?? names[Math.floor(dealt(id, 'walk') * names.length)] ?? 'stroll'];
    const own = (purpose: string, share: number) => 1 + (dealt(id, purpose) * 2 - 1) * share;
    style = Object.freeze({
      ...shape,
      step: shape.step * own('step', 0.035),
      width: shape.width * own('width', 0.08),
      toeOut: shape.toeOut * own('toes', 0.25),
      sway: shape.sway * own('sway', 0.15),
      arms: Math.max(
        ABOUT.test(id) ? 0.84 + 0.14 * dealt(id, 'arms') : 0,
        Math.min(1, shape.arms * own('arms', 0.12))
      ),
      lead: dealt(id, 'lead') < 0.5 ? 1 : -1,
    });
    known.set(id, style);
  }
  return style;
}

/** C2: turns, starts and stops in steps. Read here and not in `communityLife.ts`,
 * whose every quoted word is a task to translate (`communityTaskText.test.ts`). */
export const WALKING = artTerm('C2');
