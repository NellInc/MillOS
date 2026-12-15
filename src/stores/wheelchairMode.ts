import { create } from 'zustand';

/** Session preference. No change to save files, roster or replayed personnel. */
export const useWheelchairMode = create<{ enabled: boolean; setEnabled: (value: boolean) => void }>(
  (set) => ({ enabled: false, setEnabled: (enabled) => set({ enabled }) })
);
export const SEATED_EYE = 1.22;
