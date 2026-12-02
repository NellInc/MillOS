/**
 * Drives the adaptive-resolution governor from the render loop.
 *
 * Inert unless the visitor has switched Adaptive Resolution on, and always
 * inert while `active` is false (benchmark runtime, or adaptive quality owns
 * the frame rate), while the frame is held (`holdFrame` sets the frameloop to
 * 'never'), while the tab is hidden and until startup is ready: loading is
 * many seconds of slow frames, and its end would read as a step's gain. Any
 * change to the canvas inputs the visitor owns (Resolution Scale, tier, screen
 * ratio) restarts it at full resolution. Turning it off restores full
 * resolution at once.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGraphicsStore } from '../stores/graphicsStore';
import { useAdaptiveResolutionStore } from '../stores/adaptiveResolutionStore';
import {
  RESOLUTION_FACTOR_STEP,
  createResolutionGovernor,
  stepResolutionGovernor,
} from '../utils/adaptiveResolution';
import { canvasDpr, useDevicePixelRatio } from './useDevicePixelRatio';
import { getStartupSnapshot, subscribeStartup } from '../utils/startupReadiness';

const readStartupReady = (): boolean => getStartupSnapshot().ready;

export function useAdaptiveResolution(active: boolean): void {
  const startupReady = useSyncExternalStore(subscribeStartup, readStartupReady, readStartupReady);
  const enabled = useAdaptiveResolutionStore((state) => state.enabled);
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const resolutionScale = useGraphicsStore((state) => state.graphics.resolutionScale);
  const screenRatio = useDevicePixelRatio();
  const governorRef = useRef(createResolutionGovernor());
  const running = active && enabled && startupReady;

  // Off, or a new visitor-owned input: start again at full resolution.
  useEffect(() => {
    governorRef.current = createResolutionGovernor();
    useAdaptiveResolutionStore.getState().setFactor(1);
  }, [running, quality, resolutionScale, screenRatio]);

  useFrame((state, delta) => {
    // 'never' is a held frame; any running loop ('always', 'demand') is governed.
    if (!running || state.frameloop === 'never') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const governor = governorRef.current;
    const before = governor.factor;
    const scale = Number.isFinite(resolutionScale) && resolutionScale > 0 ? resolutionScale : 1;
    const canLower =
      canvasDpr(screenRatio, scale * (before - RESOLUTION_FACTOR_STEP), quality) <
      canvasDpr(screenRatio, scale * before, quality) - 1e-6;
    stepResolutionGovernor(governor, delta * 1000, canLower);
    if (governor.factor !== before) {
      useAdaptiveResolutionStore.getState().setFactor(governor.factor);
    }
  });
}
