import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { showPageTrouble } from '../stores/pageTroubleStore';
import { isMillUnsaved } from '../stores/savedShiftStore';
import { shiftWritesBlocked, suspendShiftWrites } from '../stores/storage';
import { logger } from '../utils/logger';
import { centralTick } from './CentralTickSystem';
import { PlantRollbackError } from './plantStep';

/** Failed ticks in a row (half a second apart) before the player is told. */
export const PLANT_FAULT_LIMIT = 3;

/**
 * The plant's update writes the clock before it steps trucks, orders and the
 * Chronicle, so an error part-way through let the clock run on over a stopped
 * mill, with nothing but a console line to show for it. After
 * PLANT_FAULT_LIMIT failures in a row the clock is held and the player gets a
 * card with Reload.
 *
 * Saving stops at the first failure, for the shift record and the stores saved
 * beside it alike, so the last record from before it is what a reload brings
 * back. The watched plant restores its last complete step before another
 * attempt. A failed restoration is terminal even on the first failure.
 * Saving starts again if the next tick runs clean. Once the player has been
 * told, nothing here lets go: a held tick does no work, so it is no sign that
 * the fault has passed. A mill that was not being saved before the fault is said
 * to be unsaved, and can be taken as a copy.
 * Working if an error on every tick stops the clock by the third, shows one
 * card, and leaves the saved record as it was before the first.
 */
export function watchPlantFaults(): () => void {
  const failing = new Set<string>();
  let resumeSaving: (() => void) | null = null;
  let unsaved = false;
  let told = false;

  // Closing the card leaves Reset accessible. A pace change from another
  // feature must never advance a mill whose restoration could not be verified.
  const stopClockWatch = useGameSimulationStore.subscribe((state) => {
    if (told && state.gameSpeed > 0) state.holdClock('gameError');
  });

  const stop = centralTick.watchCritical((id, failures, error) => {
    if (failures === 0) {
      failing.delete(id);
      if (told || failing.size > 0) return;
      resumeSaving?.();
      resumeSaving = null;
      return;
    }
    failing.add(id);
    // Read before saving stops here, which would make every mill an unsaved one.
    if (!resumeSaving) unsaved = isMillUnsaved();
    // Another tab may already hold the shift; its block is not ours to lift.
    if (!resumeSaving && !shiftWritesBlocked()) resumeSaving = suspendShiftWrites();
    if (failures < PLANT_FAULT_LIMIT && !(error instanceof PlantRollbackError)) return;
    // Again on a later failure, should a feature have started the clock.
    useGameSimulationStore.getState().holdClock('gameError');
    if (told) return;
    told = true;
    logger.error(`[plantFaultWatch] '${id}' failed ${failures} ticks in a row; clock held:`, error);
    showPageTrouble('gameError', unsaved);
  });

  return () => {
    stopClockWatch();
    stop();
    if (!told) resumeSaving?.();
  };
}
