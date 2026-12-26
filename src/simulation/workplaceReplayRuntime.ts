import { onPlantRollback } from '../systems/plantStep';

/** In-memory, component-owned continuation state for the synthetic replay lab. */
interface ReplayParticipant<T> {
  capture: () => T;
  restore: (state: T) => void;
}
/**
 * What a scene part hands over is data all the way down: a function anywhere in
 * it cannot be copied, and the copy failing means no save is written at all. The
 * flour laboratory's bench once stopped every save that way.
 * Working if a part that hands over a function does not compile.
 */
type SavedData<T> = T extends (...args: never[]) => unknown
  ? never
  : T extends object
    ? { [K in keyof T]: SavedData<T[K]> }
    : T;
const participants = new Map<string, ReplayParticipant<unknown>>();
export const REQUIRED_REPLAY_PARTICIPANTS = [
  'trucks',
  'forklift:forklift-1',
  'forklift:forklift-2',
  'forklift-crossings',
  'personnel',
  'machine-metrics',
  'app-controls',
] as const;

export function registerReplayParticipant<T>(
  id: string,
  participant: ReplayParticipant<T> & { capture: () => NoInfer<SavedData<T>> }
) {
  const owner = participant as ReplayParticipant<unknown>;
  participants.set(id, owner);
  return () => {
    if (participants.get(id) === owner) participants.delete(id);
  };
}

export function captureReplayParticipants() {
  return [...participants].map(([id, owner]) => ({
    id,
    owner,
    value: structuredClone(owner.capture()),
  }));
}
export type ReplayParticipants = ReturnType<typeof captureReplayParticipants>;
export function replayParticipantsAvailable(snapshot: ReplayParticipants) {
  return snapshot.every(({ id, owner }) => participants.get(id) === owner);
}
export function missingReplayParticipants() {
  return REQUIRED_REPLAY_PARTICIPANTS.filter((id) => !participants.has(id));
}
let restoring = false;
export const isWorkplaceReplayRestoring = () => restoring;
export function restoreReplayParticipants(snapshot: ReplayParticipants) {
  if (!replayParticipantsAvailable(snapshot)) throw new Error('Replay scene changed.');
  restoring = true;
  try {
    snapshot.forEach(({ owner, value }) => owner.restore(structuredClone(value)));
  } finally {
    restoring = false;
  }
}

interface ReplayClock {
  epoch: number;
  milliseconds: number;
  randomState: number;
}
let clock: ReplayClock | null = null;
export const isWorkplaceReplayActive = () => clock !== null;
export function beginReplayClock(seed: number, epoch: number) {
  const safeEpoch = Number.isFinite(epoch) ? epoch : Date.now();
  const safeSeed = Number.isFinite(seed) ? seed : 1;
  clock = { epoch: safeEpoch, milliseconds: 0, randomState: safeSeed >>> 0 || 1 };
}
export function endReplayClock() {
  clock = null;
}

// A retained or forgotten replay review writes the workplace at once; the
// physical session listens here (the replay store cannot be imported there
// without a module cycle) to write the plant record in the same microtask.
const replayRecordListeners = new Set<() => void>();
export function onReplayRecordChanged(listener: () => void): () => void {
  replayRecordListeners.add(listener);
  return () => replayRecordListeners.delete(listener);
}
export function notifyReplayRecordChanged(): void {
  [...replayRecordListeners].forEach((listener) => {
    try {
      listener();
    } catch {
      // Keep independent replay-record observers isolated from one listener throwing.
    }
  });
}
export function advanceReplayClock(milliseconds: number) {
  if (clock && Number.isFinite(milliseconds) && milliseconds > 0) {
    const previous = { ...clock };
    onPlantRollback(() => {
      clock = previous;
    });
    clock.milliseconds += milliseconds;
  }
}
export const workplaceSimulationNow = () => (clock ? clock.epoch + clock.milliseconds : Date.now());
export function workplaceSimulationRandom() {
  if (!clock) return Math.random();
  let x = clock.randomState;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  clock.randomState = x >>> 0;
  return clock.randomState / 4294967296;
}
