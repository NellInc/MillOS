/**
 * How the view turns on a walk: its speed, and which way up and down go.
 *
 * One choice for all four ways of looking (the captured mouse, a drag, the
 * arrow keys and a phone's touch), read at each input, never in a render. It is
 * the person's preference, not simulation state: Reset Simulation keeps it.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeJSONStorage } from './storage';

export const LOOK_SETTINGS_STORAGE_KEY = 'millos-look';
export const LOOK_SPEED = { min: 0.5, max: 2, step: 0.1, standard: 1 } as const;

interface LookSettingsState {
  speed: number;
  /** Pull back to look up, as in an aircraft. */
  invertVertical: boolean;
  setSpeed: (speed: number) => void;
  setInvertVertical: (invert: boolean) => void;
}

/** A saved or dragged speed within the slider's range; anything unreadable is standard. */
export const sanitizeLookSpeed = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(LOOK_SPEED.max, Math.max(LOOK_SPEED.min, value)) * 100) / 100
    : LOOK_SPEED.standard;

export const useLookSettings = create<LookSettingsState>()(
  persist(
    (set) => ({
      speed: LOOK_SPEED.standard,
      invertVertical: false,
      setSpeed: (speed) => set({ speed: sanitizeLookSpeed(speed) }),
      setInvertVertical: (invert) => set({ invertVertical: invert === true }),
    }),
    {
      name: LOOK_SETTINGS_STORAGE_KEY,
      storage: safeJSONStorage,
      version: 1,
      partialize: ({ speed, invertVertical }) => ({ speed, invertVertical }),
      merge: (persisted, current) => {
        const saved = persisted as
          | Partial<Record<'speed' | 'invertVertical', unknown>>
          | null
          | undefined;
        return {
          ...current,
          speed: sanitizeLookSpeed(saved?.speed),
          invertVertical: saved?.invertVertical === true,
        };
      },
    }
  )
);

/** Scale on a turn left or right. */
export const lookYawScale = (): number => useLookSettings.getState().speed;
/** Scale on a turn up or down, negative when the player has turned it over. */
export const lookPitchScale = (): number => {
  const { speed, invertVertical } = useLookSettings.getState();
  return invertVertical ? -speed : speed;
};
