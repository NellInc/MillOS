/**
 * The Adaptive Resolution switch and the factor it currently applies.
 *
 * `enabled` is the visitor's choice and persists; it starts off (D-052: the
 * picture never changes by itself unless the visitor asks for it). `factor`
 * is session-only and never saved, so a lowered resolution cannot outlive the
 * session that needed it. App multiplies Resolution Scale by `factor` inside
 * `canvasDpr`'s clamp; `useAdaptiveResolution` is the only writer of it.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeJSONStorage } from './storage';

export const ADAPTIVE_RESOLUTION_STORAGE_KEY = 'millos-adaptive-resolution';

export interface AdaptiveResolutionState {
  enabled: boolean;
  factor: number;
  setEnabled: (enabled: boolean) => void;
  setFactor: (factor: number) => void;
}

const sanitizeFactor = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0.25, value)) : 1;

export const useAdaptiveResolutionStore = create<AdaptiveResolutionState>()(
  persist(
    (set) => ({
      enabled: false,
      factor: 1,
      setEnabled: (enabled) => set(enabled ? { enabled: true } : { enabled: false, factor: 1 }),
      setFactor: (factor) => set({ factor: sanitizeFactor(factor) }),
    }),
    {
      name: ADAPTIVE_RESOLUTION_STORAGE_KEY,
      storage: safeJSONStorage,
      version: 1,
      partialize: (state) => ({ enabled: state.enabled }),
      merge: (persisted, current) => ({
        ...current,
        enabled: (persisted as Partial<{ enabled: unknown }> | null | undefined)?.enabled === true,
      }),
    }
  )
);
