import { visualTerm } from '../runtime/visualTerms';
import { useGraphicsStore } from '../stores/graphicsStore';

// Keep the diagnostic and the user's preference independent. No new GL storage
// until an eligible material actually draws with the setting enabled.
export function distanceFieldsEnabled() {
  const { graphics } = useGraphicsStore.getState();
  return graphics.enableDistanceFields && graphics.quality !== 'low';
}

export function distanceTerm(name: string) {
  const strength = visualTerm(name);
  return {
    get value() {
      return distanceFieldsEnabled() ? strength.value : 0;
    },
  };
}
