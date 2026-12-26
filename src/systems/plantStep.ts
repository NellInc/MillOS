/**
 * A plant step runs synchronously. Hold outward notifications until every
 * ledger has accepted it. Repeated requests for the same telemetry sample
 * become a single reading of the committed plant. Outside a step (including
 * player commands) publication remains synchronous.
 */
type Action = () => void;
let publications: Set<Action> | null = null;
let undo: Action[] | null = null;

export function deferPlantPublication(publish: Action): boolean {
  if (!publications) return false;
  publications.add(publish);
  return true;
}

/** Non-store owners register their small, private cursors here. */
export function onPlantRollback(restore: Action): void {
  undo?.push(restore);
}

export class PlantRollbackError extends Error {
  constructor(
    readonly failure: unknown,
    readonly restoration: unknown
  ) {
    super('Could not restore the last committed plant step');
  }
}

export function commitPlantStep(advance: Action): void {
  if (publications) throw new Error('Nested plant step');
  const pending = (publications = new Set<Action>());
  const restores: Action[] = [];
  undo = restores;
  try {
    advance();
  } catch (failure) {
    undo = null;
    const errors: unknown[] = [];
    for (let i = restores.length - 1; i >= 0; i--) {
      try {
        restores[i]();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new PlantRollbackError(failure, errors);
    throw failure;
  } finally {
    publications = null;
    undo = null;
  }
  // A broken observer cannot unship a truck or cause a second settlement.
  for (const publish of pending) {
    try {
      publish();
    } catch (error) {
      console.error('[plantStep] publication failed:', error);
    }
  }
}
