import { create } from 'zustand';

/**
 * Audio Analyzer Store
 *
 * Zustand store exposing reactive FFT frequency band data for audio-reactive visuals.
 * Updated at 30fps by the useAudioReactive hook.
 */

export interface AudioAnalyzerState {
  /** Bass level (0-1): ~0-1.5kHz normalized amplitude (FFT bins at 48kHz) */
  bassLevel: number;
  /** Mid level (0-1): ~1.5-6kHz normalized amplitude */
  midLevel: number;
  /** Treble level (0-1): ~6-24kHz normalized amplitude */
  trebleLevel: number;
  /** Overall level (0-1): Weighted average of all bands */
  overallLevel: number;
  /** True when audio muted (uses simulated values) */
  isFallbackMode: boolean;
  /** Last update timestamp for fallback animation */
  lastUpdateTime: number;
}

interface AudioAnalyzerActions {
  /** Update from FFT data (called by analyzer at 30fps) */
  updateFromFFT: (bass: number, mid: number, treble: number) => void;
  /** Update with simulated fallback values */
  updateFallback: (time: number) => void;
  /** Set fallback mode state */
  setFallbackMode: (enabled: boolean) => void;
  /** Reset all levels to zero */
  reset: () => void;
}

const INITIAL_STATE: AudioAnalyzerState = {
  bassLevel: 0,
  midLevel: 0,
  trebleLevel: 0,
  overallLevel: 0,
  isFallbackMode: false,
  lastUpdateTime: 0,
};

export const useAudioAnalyzerStore = create<AudioAnalyzerState & AudioAnalyzerActions>((set) => ({
  ...INITIAL_STATE,

  updateFromFFT: (bass, mid, treble) => {
    const clampUnit = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
    const safeBass = clampUnit(bass);
    const safeMid = clampUnit(mid);
    const safeTreble = clampUnit(treble);
    // Weighted average: bass contributes more to "energy" feel
    const overall = safeBass * 0.5 + safeMid * 0.35 + safeTreble * 0.15;
    set({
      bassLevel: safeBass,
      midLevel: safeMid,
      trebleLevel: safeTreble,
      overallLevel: overall,
      lastUpdateTime: performance.now(),
    });
  },

  updateFallback: (time) => {
    const safeTime = Number.isFinite(time) ? time : 0;
    // Generate smooth sinusoidal values for fallback mode
    // Different frequencies for each band create varied animation
    const bass = 0.3 + 0.2 * Math.sin(safeTime * 0.001); // Slow pulse
    const mid = 0.25 + 0.15 * Math.sin(safeTime * 0.002 + 1); // Medium pulse
    const treble = 0.1 + 0.1 * Math.sin(safeTime * 0.003 + 2); // Fast subtle pulse
    const overall = bass * 0.5 + mid * 0.35 + treble * 0.15;

    set({
      bassLevel: bass,
      midLevel: mid,
      trebleLevel: treble,
      overallLevel: overall,
      lastUpdateTime: safeTime,
    });
  },

  // Called every analyser tick; returning the same state skips the notification.
  setFallbackMode: (enabled) =>
    set((state) => (state.isFallbackMode === enabled ? state : { isFallbackMode: enabled })),

  reset: () => set(INITIAL_STATE),
}));

// Selector hooks for optimal re-render performance
export const useBassLevel = () => useAudioAnalyzerStore((state) => state.bassLevel);
export const useTrebleLevel = () => useAudioAnalyzerStore((state) => state.trebleLevel);
