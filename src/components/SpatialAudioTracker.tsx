import { useEffect, useMemo, useRef } from 'react';
import { WalkSoundstage } from '../audio/walkSoundstage';
import { firstPersonPose } from '../utils/firstPersonPose';
import { LIGHTNING, lightningAt } from './environment/weather/lightning';
import { useFrame, useThree } from '@react-three/fiber';
import { audioManager } from '../utils/audioManager';
import { shownWeather } from '../simulation/liveSky';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { shouldRunThisFrame } from '../utils/frameThrottle';
import { useGraphicsStore } from '../stores/graphicsStore';

/**
 * SpatialAudioTracker component
 * Tracks camera position and updates the audio manager for spatial audio calculations.
 * Sounds from forklifts, machines, etc. will be louder when the camera is closer.
 * Also updates time-of-day audio based on game time.
 */
export const SpatialAudioTracker: React.FC = () => {
  // Select only the camera so size or pointer changes do not re-render the tracker.
  const camera = useThree((state) => state.camera);
  const lastCameraPosRef = useRef<[number, number, number]>([Infinity, Infinity, Infinity]);
  const previousFramePosRef = useRef<[number, number, number]>([Infinity, Infinity, Infinity]);
  const elapsedRef = useRef(0);
  const walk = useMemo(() => new WalkSoundstage(), []);
  useEffect(() => () => walk.clear(), [walk]);
  const lastGameTimeRef = useRef<number | null>(null);
  const lastWeatherRef = useRef<string | null>(null);

  const flash = useRef({ light: 0, bearing: 0, height: 0 });
  useFrame((state, delta) => {
    // Same-page reference for the experiment, never a quality override.
    // Silent/uninitialised audio keeps the old cheap cadence; there are no
    // moving voices whose listener position needs the faster latch yet.
    const reference =
      useGraphicsStore.getState().graphics.perfDebug.disableTimeBasedAudio ||
      !audioManager.initialized ||
      audioManager.muted;
    if (reference && !shouldRunThisFrame(2)) return;
    elapsedRef.current += Math.max(0, delta);
    const due = reference || elapsedRef.current + 1e-6 >= 0.1;

    // Update audio only when camera position changes meaningfully to reduce duplicate work
    const { x, y, z } = camera.position;
    const [lastX, lastY, lastZ] = lastCameraPosRef.current;
    const moved =
      Math.abs(x - lastX) > 0.01 || Math.abs(y - lastY) > 0.01 || Math.abs(z - lastZ) > 0.01;
    const previous = previousFramePosRef.current;
    const jump =
      Math.max(Math.abs(x - previous[0]), Math.abs(y - previous[1]), Math.abs(z - previous[2])) > 2;
    const first = !Number.isFinite(lastX);
    const refresh = due || jump || first;
    if (moved) {
      // Vehicle sources read the current listener every frame. Only background
      // gain recalculation waits for 100 ms; jumps and acoustic-region changes
      // (inside/outside or a dock opening) refresh immediately.
      audioManager.updateCameraPosition(x, y, z, refresh);
      if (refresh) {
        lastCameraPosRef.current[0] = x;
        lastCameraPosRef.current[1] = y;
        lastCameraPosRef.current[2] = z;
      }
    }
    if (refresh) {
      const basis = camera.matrixWorld?.elements;
      const walking = firstPersonPose.active;
      const rightX = walking ? Math.cos(firstPersonPose.yaw) : (basis?.[0] ?? 1);
      const rightZ = walking ? -Math.sin(firstPersonPose.yaw) : (basis?.[2] ?? 0);
      walk.update(
        walking || basis ? audioManager.walkOutput : null,
        camera.position,
        elapsedRef.current,
        rightX,
        rightZ,
        basis
      );
      // Sample the same flash 2.4 seconds later. Its several swells make one roll.
      const seconds = (state?.clock?.elapsedTime ?? 0) - 2.4;
      const bolt = flash.current;
      if (seconds > 0 && lastWeatherRef.current === 'storm') lightningAt(seconds, bolt);
      else bolt.light = 0;
      audioManager.updateListener?.(
        rightX,
        rightZ,
        bolt.light > 0.05 ? Math.floor(seconds / LIGHTNING.spell) : -1,
        0.67 * (Math.sin(bolt.bearing) * rightX + Math.cos(bolt.bearing) * rightZ)
      );
    }

    previous[0] = x;
    previous[1] = y;
    previous[2] = z;
    // No catch-up loop after a stall. Independent of game pace and pause.
    if (refresh) {
      const elapsed = elapsedRef.current;
      elapsedRef.current =
        due && !jump && !first
          ? Math.max(0, elapsed - Math.floor((elapsed + 1e-6) / 0.1) * 0.1)
          : 0;
    }

    // Update time-of-day audio only when the store value changes
    // PERF FIX: Read from getState() instead of subscription to avoid re-renders on gameTime change
    const { gameTime, weather: named } = useGameSimulationStore.getState();
    const weather = shownWeather(named);
    if (lastGameTimeRef.current !== gameTime) {
      audioManager.updateTimeOfDay(gameTime);
      lastGameTimeRef.current = gameTime;
    }
    if (lastWeatherRef.current !== weather) {
      audioManager.updateWeather(weather);
      lastWeatherRef.current = weather;
    }
  });

  return null;
};
