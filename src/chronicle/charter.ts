import { copy } from './charter.messages';
/**
 * Site charter: the start options (Predynastic Egypt's four columns of perks,
 * Old Kingdom's game parameters). Harder choices add to the final score.
 */
import type {
  Charter,
  CharterTier,
  ChronicleLength,
  ChronicleMode,
  CropKind,
  CustomerTemper,
  Fortune,
  GrainSupply,
  MillTemper,
  PlantCondition,
} from './types';

export interface CharterOption<T extends string> {
  id: T;
  label: string;
  tier: CharterTier;
  effect: string;
  score: number;
}

export interface CharterColumn<T extends string> {
  key: keyof Omit<Charter, 'seed'>;
  label: string;
  options: readonly CharterOption<T>[];
}

export const GRAIN_OPTIONS: readonly CharterOption<GrainSupply>[] = [
  {
    id: 'cooperative',
    label: 'Cooperative growers',
    tier: 'beginner',
    effect: 'steady crop years',
    score: 0,
  },
  {
    id: 'open_market',
    label: 'Open market',
    tier: 'historical',
    effect: 'crop years vary',
    score: 1,
  },
  {
    id: 'marginal',
    label: 'Marginal harvests',
    tier: 'hard',
    effect: 'poor years are common',
    score: 2,
  },
];

export const PLANT_OPTIONS: readonly CharterOption<PlantCondition>[] = [
  {
    id: 'overhauled',
    label: 'Recently overhauled',
    tier: 'beginner',
    effect: 'wear x0.85, fund 300',
    score: 0,
  },
  {
    id: 'working',
    label: 'Working plant',
    tier: 'historical',
    effect: 'wear x1.00, fund 240',
    score: 1,
  },
  { id: 'tired', label: 'Tired machinery', tier: 'hard', effect: 'wear x1.25, fund 180', score: 2 },
];

export const CUSTOMER_OPTIONS: readonly CharterOption<CustomerTemper>[] = [
  {
    id: 'loyal',
    label: 'Loyal locals',
    tier: 'beginner',
    effect: 'customers start warm',
    score: 0,
  },
  {
    id: 'mixed',
    label: 'Mixed book',
    tier: 'historical',
    effect: 'customers start neutral',
    score: 1,
  },
  {
    id: 'demanding',
    label: 'Demanding buyers',
    tier: 'hard',
    effect: 'customers start cool',
    score: 2,
  },
];

export const FORTUNE_OPTIONS: readonly CharterOption<Fortune>[] = [
  {
    id: 'kind',
    label: 'Kind fortune',
    tier: 'beginner',
    effect: 'good events more often; never two bad in a row',
    score: 0,
  },
  { id: 'even', label: 'Even fortune', tier: 'historical', effect: 'events balanced', score: 1 },
  {
    id: 'hard',
    label: 'Hard fortune',
    tier: 'hard',
    effect: 'bad events more often',
    score: 3,
  },
];

export const MODE_OPTIONS: readonly CharterOption<ChronicleMode>[] = [
  {
    id: 'historical',
    label: 'Historical chronicle',
    tier: 'historical',
    effect: 'trials, events and forecasts',
    score: 0,
  },
  {
    id: 'no_trials',
    label: 'No trials',
    tier: 'beginner',
    effect: 'events and forecasts only',
    score: 0,
  },
  { id: 'sandbox', label: 'Sandbox', tier: 'beginner', effect: 'no events or trials', score: 0 },
];

/** D3 (item 4.2): the same chronicle in 63 or 27 shifts; neither changes the score. */
export const LENGTH_OPTIONS: readonly CharterOption<ChronicleLength>[] = [
  {
    id: 'full',
    label: 'Full chronicle',
    tier: 'historical',
    effect: '63 shifts, long enough to reach the last era',
    score: 0,
  },
  {
    id: 'short',
    label: 'Short chronicle',
    tier: 'beginner',
    effect: '27 shifts, the same trials and years closer together',
    score: 0,
  },
];

/** GW1: whether the partner always knows the plant (simulation/unsettled.ts); neither changes the score. */
export const MILL_OPTIONS: readonly CharterOption<MillTemper>[] = [
  {
    id: 'settled',
    label: 'Settled mill',
    tier: 'beginner',
    effect: 'trucks keep their bookings; a worn unit fails at its limit',
    score: 0,
  },
  {
    id: 'unsettled',
    label: 'Unsettled mill',
    tier: 'hard',
    effect: 'the road runs quick or slow; a worn unit can fail before its limit',
    score: 0,
  },
];

export const CHARTER_COLUMNS = [
  { key: 'grain', label: 'Grain supply', options: GRAIN_OPTIONS },
  { key: 'plant', label: 'Plant condition', options: PLANT_OPTIONS },
  { key: 'customers', label: 'Customers', options: CUSTOMER_OPTIONS },
  { key: 'fortune', label: 'Fortune', options: FORTUNE_OPTIONS },
  { key: 'mode', label: 'Chronicle', options: MODE_OPTIONS },
  { key: 'length', label: 'Length', options: LENGTH_OPTIONS },
  { key: 'mill', label: 'Mill', options: MILL_OPTIONS },
] as const;

/** Columns a charter stores only off these answers, so older saves and links read as they did. */
export const UNSTORED_CHOICES = { length: 'full', mill: 'settled' } as const;

export const DEFAULT_CHARTER: Omit<Charter, 'seed'> = {
  grain: 'cooperative',
  plant: 'overhauled',
  customers: 'loyal',
  fortune: 'kind',
  mode: 'historical',
};

/**
 * Fortune weights events and forecasts, and a sandbox draws neither: there its
 * hardest setting is hard in name only, so it earns nothing.
 */
export function fortuneCounts(mode: ChronicleMode): boolean {
  return mode !== 'sandbox';
}

export function charterScore(charter: Omit<Charter, 'seed'>): number {
  return (
    (GRAIN_OPTIONS.find((o) => o.id === charter.grain)?.score ?? 0) +
    (PLANT_OPTIONS.find((o) => o.id === charter.plant)?.score ?? 0) +
    (CUSTOMER_OPTIONS.find((o) => o.id === charter.customers)?.score ?? 0) +
    (fortuneCounts(charter.mode)
      ? (FORTUNE_OPTIONS.find((o) => o.id === charter.fortune)?.score ?? 0)
      : 0)
  );
}

export function charterWearMultiplier(plant: PlantCondition): number {
  return plant === 'overhauled' ? 0.85 : plant === 'tired' ? 1.25 : 1;
}

export function charterStartingRelationship(customers: CustomerTemper): number {
  return customers === 'loyal' ? 72 : customers === 'demanding' ? 30 : 50;
}

/** Base fund units at signing. */
export function charterStartingFund(charter: Omit<Charter, 'seed'>): number {
  return charter.plant === 'tired' ? 180 : charter.plant === 'working' ? 240 : 300;
}

/** Crop-year weights by grain supply. */
export function cropWeights(grain: GrainSupply): Record<CropKind, number> {
  if (grain === 'cooperative') return { typical: 6, bountiful: 2, dry: 1, wet: 1, sprouted: 0 };
  if (grain === 'open_market') return { typical: 4, bountiful: 2, dry: 2, wet: 2, sprouted: 1 };
  return { typical: 3, bountiful: 1, dry: 2, wet: 3, sprouted: 2 };
}

/** Weight multiplier applied to events of each polarity. */
export function fortuneWeights(fortune: Fortune): {
  positive: number;
  negative: number;
  neutral: number;
} {
  if (fortune === 'kind') return { positive: 1.6, negative: 0.7, neutral: 1 };
  if (fortune === 'hard') return { positive: 0.7, negative: 1.6, neutral: 1 };
  return { positive: 1, negative: 1, neutral: 1 };
}

export function fortuneForecastShift(fortune: Fortune): number {
  return fortune === 'kind' ? -0.1 : fortune === 'hard' ? 0.1 : 0;
}

/** A turn is one closed shift report: eight game hours (docs/CHRONICLE.md, "The beat"). */
export const SHIFT_GAME_MINUTES = 480;

/**
 * Real hours a run of shifts takes at a pace in game seconds per real second,
 * for the commitment the Sign button states (report 07, F13). 0 for no pace.
 */
export function realHoursForShifts(shifts: number, gameSpeed: number): number {
  return Number.isFinite(gameSpeed) && gameSpeed > 0 && Number.isFinite(shifts) && shifts > 0
    ? (shifts * SHIFT_GAME_MINUTES * 60) / gameSpeed / 3600
    : 0;
}

export const TRAINING_MODE = {
  costMultiplier: 0.75,
  forecastShift: -0.25,
  scorePenalty: 2,
} as const;

export function getCharterColumns() {
  return CHARTER_COLUMNS.map((column) => ({
    ...column,
    label: copy(column.label),
    options: column.options.map((option) => ({
      ...option,
      label: copy(option.label),
      effect: copy(option.effect),
    })),
  }));
}
