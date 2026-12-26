import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { isWet } from './wetDayPlan';

/**
 * How much more the lamps indoors have to do under a wet sky, 0 to 1 (art entry C11): all
 * of it by day, none once the street is lit. The street's own lamps keep to the hour,
 * whatever the weather (D-044, Nell).
 */
export const gloom = (streetLamps: number) =>
  isWet(shownWeather(useGameSimulationStore.getState().weather)) ? 1 - streetLamps : 0;
