import { create } from 'zustand';
import type { SpeedZoneShape } from '../simulation/speedZonePlacement';

/**
 * The zone being typed in the Safety panel's form, or null while no form is
 * open: ForkliftSystem draws it on the floor, with the zones already set.
 * Never saved.
 */
export const useSpeedZoneDraft = create<{ draft: SpeedZoneShape | null }>()(() => ({
  draft: null,
}));
