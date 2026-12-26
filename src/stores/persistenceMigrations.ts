import { MAX_GAME_SPEED } from '../simulation/pace';

type PlainRecord = Record<string, unknown>;

function asRecord(value: unknown): PlainRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as PlainRecord)
    : null;
}

function finiteNumber(value: unknown, minimum: number, maximum: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : undefined;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function stringArray(value: unknown, maximum = 500): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.filter((item): item is string => typeof item === 'string'))].slice(
    -maximum
  );
}

// The pace ceiling belongs to the one time model.
export { MAX_GAME_SPEED };

export function sanitizeGameSpeed(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_GAME_SPEED, Math.max(0, value))
    : fallback;
}

export interface PersistedGameSimulationState {
  gameTime?: number;
  gameDay?: number;
  gameSpeed?: number;
  weather?: 'clear' | 'cloudy' | 'rain' | 'storm';
}

export function sanitizeGameSimulationState(value: unknown): PersistedGameSimulationState {
  const source = asRecord(value);
  if (!source) return {};
  const output: PersistedGameSimulationState = {};

  if (typeof source.gameTime === 'number' && Number.isFinite(source.gameTime)) {
    output.gameTime = ((source.gameTime % 24) + 24) % 24;
  }
  if (typeof source.gameDay === 'number' && Number.isFinite(source.gameDay)) {
    output.gameDay = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(source.gameDay)));
  }
  if (typeof source.gameSpeed === 'number' && Number.isFinite(source.gameSpeed)) {
    output.gameSpeed = sanitizeGameSpeed(source.gameSpeed);
  }
  if (
    source.weather === 'clear' ||
    source.weather === 'cloudy' ||
    source.weather === 'rain' ||
    source.weather === 'storm'
  ) {
    output.weather = source.weather;
  }

  return output;
}

export interface PersistedUIState {
  hasSeenIntro?: boolean;
  journeyVisible?: boolean;
  journeyOrderId?: string | null;
  inspectedMachineIds?: string[];
  showZones?: boolean;
  panelMinimized?: boolean;
  uiScale?: number;
  legendPosition?: { x: number; y: number };
  showMiniMap?: boolean;
  showFPSCounter?: boolean;
  /** Phones: play with the device upright; absent before, and in most saves. */
  playUpright?: boolean;
}

export function sanitizeUIState(value: unknown): PersistedUIState {
  const source = asRecord(value);
  if (!source) return {};
  const output: PersistedUIState = {};
  const booleanKeys = [
    'hasSeenIntro',
    'journeyVisible',
    'showZones',
    // showAIPanel is no longer saved (App owns the AI panel); an older
    // record's value is dropped here rather than restored into a dead field.
    'panelMinimized',
    'showMiniMap',
    // First-person and blueprint views are never restored, so an older
    // record's fpsMode and blueprintMode are dropped here, not parsed.
    'showFPSCounter',
    'playUpright',
  ] as const;
  booleanKeys.forEach((key) => {
    const candidate = booleanValue(source[key]);
    if (candidate !== undefined) output[key] = candidate;
  });
  if (source.journeyOrderId === null || typeof source.journeyOrderId === 'string')
    output.journeyOrderId = source.journeyOrderId;
  const inspections = stringArray(source.inspectedMachineIds, 100);
  if (inspections) output.inspectedMachineIds = inspections;
  // The saved theme is retired: no control has set it since the December 2025
  // shell change, so an older record's 'light' (or 'dark') is dropped here and
  // the store's dark default stands.
  const uiScale = finiteNumber(source.uiScale, 0.9, 1.5);
  if (uiScale !== undefined) output.uiScale = uiScale;
  const position = asRecord(source.legendPosition);
  const x = finiteNumber(position?.x, -100000, 100000);
  const y = finiteNumber(position?.y, -100000, 100000);
  if (x !== undefined && y !== undefined) output.legendPosition = { x, y };
  return output;
}

export interface PersistedKnowledgeState {
  unlockedEntries?: string[];
  readEntries?: string[];
  /** Cutaway lessons finished, each once (plan 7.2); absent before. */
  completedLessons?: string[];
  /** Milling science field checks passed in Datalinks; absent before. */
  completedChecks?: string[];
  showTooltips?: boolean;
  showLoadingQuotes?: boolean;
  showUnlockNotifications?: boolean;
}

export function sanitizeKnowledgeState(value: unknown): PersistedKnowledgeState {
  const source = asRecord(value);
  if (!source) return {};
  const output: PersistedKnowledgeState = {};
  const unlockedEntries = stringArray(source.unlockedEntries, 2000);
  const readEntries = stringArray(source.readEntries, 2000);
  if (unlockedEntries) output.unlockedEntries = unlockedEntries;
  if (readEntries) output.readEntries = readEntries;
  const completedLessons = stringArray(source.completedLessons, 64);
  if (completedLessons) output.completedLessons = completedLessons;
  const completedChecks = stringArray(source.completedChecks, 64);
  if (completedChecks) output.completedChecks = completedChecks;
  // A save's showAINarration (the cut AI reflection cards' switch, D14) is
  // not read: it is dropped here and the rest of the save restores.
  const booleanKeys = ['showTooltips', 'showLoadingQuotes', 'showUnlockNotifications'] as const;
  booleanKeys.forEach((key) => {
    const candidate = booleanValue(source[key]);
    if (candidate !== undefined) output[key] = candidate;
  });
  return output;
}
