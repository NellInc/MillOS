import React, { useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  useCameraPositionStore,
  isPositionInsideFactory,
  isPositionInDockZone,
} from '../stores/useCameraPositionStore';
import { useMobileControlStore } from '../stores/mobileControlStore';
import { SITE_LAYOUT, getVisibleSiteCellsForView } from '../constants/siteLayout';
import { resolveCameraCollision } from '../utils/cameraCollision';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useMobileDetection } from '../hooks/useMobileDetection';
import { useUIStore } from '../stores/uiStore';
import { useAnnouncementsStore } from '../stores/announcementsStore';
import { useT } from '../i18n';
import { cameraControllerMessages } from './CameraController.messages';
import {
  ORBIT_POLAR_LIMITS,
  clampNavigationDelta,
  getNavigationIntent,
  releaseNavigationKey,
  shouldHandleNavigationKey,
  shouldPreventNavigationDefault,
  syncOrbitTargetToAcceptedTranslation,
} from '../utils/cameraNavigation';

// Movement key tracking
const pressedKeys = new Set<string>();

// Reusable vector for the D-pad look offset (avoids a per-frame Vector3
// allocation while the mobile look control is held).
const _lookOffset = new THREE.Vector3();
const _viewDirection = new THREE.Vector3();

// Movement configuration
const MOVE_SPEED = 20; // Units per second
const VERTICAL_SPEED = 15; // Units per second for up/down
const SPRINT_MULTIPLIER = 3.6; // Speed multiplier when holding Shift
const MIN_CAMERA_HEIGHT = 1.5; // Minimum camera Y to prevent ground clipping (25% lower than 2.0)
const MIN_TARGET_HEIGHT = 0.5; // Minimum orbit target Y (above floor level)

/**
 * Authored preset and tour flights own their complete path and endpoint. The
 * manual collision solver must not stop one at a factory wall while it travels
 * from an exterior overview to an interior machine. Manual input cancels the
 * flight before moving, so it immediately returns to collision-protected
 * navigation even though React's `isAnimating` snapshot can remain true for
 * the rest of that frame.
 */
export const shouldResolveCameraCollisionForFrame = (
  isAnimating: boolean,
  manualMovementApplied: boolean
): boolean => !isAnimating || manualMovementApplied;

/**
 * The idle orbit is an opt-in showcase (C), off by default: an unattended
 * camera never moves by itself. When on, it turns about the orbit target by
 * time, not by frame, at the radius and height it started from, and only when
 * that whole circle is clear of the hall and every collider, checked before
 * the first step. A circle that is not clear does not turn at all, so the
 * orbit never meets geometry and nothing ever shortens its radius. Working if
 * the same angle passes at any frame rate and the camera never touches a
 * machine or enters the hall.
 */
export const IDLE_ORBIT_DEFAULT = false;
/** One full turn every 400 s: slow enough to read the site, quick enough to notice. */
export const IDLE_ORBIT_RADIANS_PER_SECOND = (2 * Math.PI) / 400;
const IDLE_ORBIT_SAMPLES = 144;

export const shouldIdleOrbit = (
  autoRotateEnabled: boolean,
  hasManualInput: boolean,
  cameraInsideFactory: boolean,
  orbitBlocked: boolean
): boolean => autoRotateEnabled && !hasManualInput && !cameraInsideFactory && !orbitBlocked;

/** Whether a full circle about `target` through `position`, at its height, meets nothing. */
export function idleOrbitPathClear(
  position: { x: number; y: number; z: number },
  target: { x: number; z: number }
): boolean {
  const dx = position.x - target.x;
  const dz = position.z - target.z;
  const radius = Math.hypot(dx, dz);
  if (radius < 1e-3) return false;
  const start = Math.atan2(dx, dz);
  let previous: [number, number, number] = [position.x, position.y, position.z];
  for (let i = 1; i <= IDLE_ORBIT_SAMPLES; i++) {
    const angle = start + (i / IDLE_ORBIT_SAMPLES) * 2 * Math.PI;
    const next: [number, number, number] = [
      target.x + Math.sin(angle) * radius,
      position.y,
      target.z + Math.cos(angle) * radius,
    ];
    if (isPositionInsideFactory(next[0], next[1], next[2], 0)) return false;
    if (resolveCameraCollision(previous, next).collidedWith) return false;
    previous = next;
  }
  return true;
}

/** Turn `position` about `target` by `angle` radians, keeping its radius and height exactly. */
export function stepIdleOrbit(
  position: THREE.Vector3,
  target: { x: number; z: number },
  angle: number
): void {
  const dx = position.x - target.x;
  const dz = position.z - target.z;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  position.x = target.x + dx * cos + dz * sin;
  position.z = target.z - dx * sin + dz * cos;
}

// Camera preset definitions based on MillOS factory zones
export interface CameraPreset {
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  description: string;
  fov?: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    name: 'Overview',
    position: [...SITE_LAYOUT.cameras.overview.position],
    target: [...SITE_LAYOUT.cameras.overview.target],
    fov: SITE_LAYOUT.cameras.overview.fov,
    description: 'Whole mill and logistics site',
  },
  {
    name: 'Silos',
    position: [...SITE_LAYOUT.cameras.silos.position],
    target: [...SITE_LAYOUT.cameras.silos.target],
    fov: SITE_LAYOUT.cameras.silos.fov,
    description: 'Raw material storage (Zone 1)',
  },
  {
    name: 'Milling',
    position: [...SITE_LAYOUT.cameras.milling.position],
    target: [...SITE_LAYOUT.cameras.milling.target],
    fov: SITE_LAYOUT.cameras.milling.fov,
    description: 'Roller mills (Zone 2)',
  },
  {
    name: 'Sifting',
    position: [...SITE_LAYOUT.cameras.sifting.position],
    target: [...SITE_LAYOUT.cameras.sifting.target],
    fov: SITE_LAYOUT.cameras.sifting.fov,
    description: 'Plansifters (Zone 3)',
  },
  {
    name: 'Packing',
    position: [...SITE_LAYOUT.cameras.packing.position],
    target: [...SITE_LAYOUT.cameras.packing.target],
    description: 'Packaging lines (Zone 4)',
  },
  {
    name: 'Shipping',
    position: [...SITE_LAYOUT.cameras.shipping.position],
    target: [...SITE_LAYOUT.cameras.shipping.target],
    description: 'Shipping dock (front)',
  },
  {
    name: 'Receiving',
    position: [...SITE_LAYOUT.cameras.receiving.position],
    target: [...SITE_LAYOUT.cameras.receiving.target],
    description: 'Receiving dock (back)',
  },
];

// Store for camera preset state
interface CameraStore {
  activePreset: number | null;
  targetPosition: THREE.Vector3 | null;
  targetLookAt: THREE.Vector3 | null;
  targetFov: number;
  isAnimating: boolean;
  /** The lens is easing back to `targetFov` with no flight running. */
  lensReturning: boolean;
  /**
   * The flight a manual takeover (an orbit drag, a zoom, W A S D) last
   * cancelled, so the detail view that opened it can still release its lens.
   * A newer flight or preset clears it.
   */
  cancelledFlight: THREE.Vector3 | null;
  setPreset: (index: number) => void;
  focusOn: (position: [number, number, number], target: [number, number, number]) => void;
  clearAnimation: () => void;
  cancelAnimation: () => void;
  /**
   * A detail view (a cutaway lesson's narrow lens) is done with the camera:
   * stop its flight if one is running and ease the lens back to the ordinary
   * 65 degrees. `owned` is the flight's targetPosition; a newer flight or
   * preset owns the camera and is left alone.
   */
  releaseFocus: (owned: THREE.Vector3 | null) => void;
}

export const useCameraStore = create<CameraStore>((set) => ({
  activePreset: null,
  targetPosition: null,
  targetLookAt: null,
  targetFov: 65,
  isAnimating: false,
  lensReturning: false,
  cancelledFlight: null,
  setPreset: (index) => {
    if (index >= 0 && index < CAMERA_PRESETS.length) {
      const preset = CAMERA_PRESETS[index];
      set({
        activePreset: index,
        targetPosition: new THREE.Vector3(...preset.position),
        targetLookAt: new THREE.Vector3(...preset.target),
        targetFov: preset.fov ?? 65,
        isAnimating: true,
        lensReturning: false,
        cancelledFlight: null,
      });
    }
  },
  focusOn: (position, target) =>
    set({
      activePreset: null,
      targetPosition: new THREE.Vector3(...position),
      targetLookAt: new THREE.Vector3(...target),
      targetFov: 65,
      isAnimating: true,
      lensReturning: false,
      cancelledFlight: null,
    }),
  clearAnimation: () => set({ isAnimating: false }),
  // Orbiting or zooming round a cutaway cancels its flight; the cutaway still
  // owns the narrow lens it set, so its close must find it. Working if a
  // cutaway orbited by the player closes back to 65 degrees.
  cancelAnimation: () =>
    set((state) => ({
      activePreset: null,
      targetPosition: null,
      targetLookAt: null,
      isAnimating: false,
      cancelledFlight: state.targetPosition ?? state.cancelledFlight,
    })),
  releaseFocus: (owned) =>
    set((state) =>
      owned &&
      (state.targetPosition === owned ||
        (state.targetPosition === null && state.cancelledFlight === owned))
        ? {
            activePreset: null,
            targetPosition: null,
            targetLookAt: null,
            isAnimating: false,
            targetFov: 65,
            lensReturning: true,
            cancelledFlight: null,
          }
        : {}
    ),
}));

// Camera controller component - must be inside Canvas
interface CameraControllerProps {
  orbitControlsRef?: React.RefObject<OrbitControlsImpl | null>;
  autoRotateEnabled?: boolean;
  /** Idle orbit speed in radians per second (time-based, not per frame). */
  targetSpeed?: number;
}

export const CameraController: React.FC<CameraControllerProps> = ({
  orbitControlsRef,
  autoRotateEnabled = IDLE_ORBIT_DEFAULT,
  targetSpeed = IDLE_ORBIT_RADIANS_PER_SECOND,
}) => {
  const { camera } = useThree();
  const {
    activePreset,
    targetPosition,
    targetLookAt,
    targetFov,
    isAnimating,
    clearAnimation,
    cancelAnimation,
  } = useCameraStore(
    useShallow((s) => ({
      activePreset: s.activePreset,
      targetPosition: s.targetPosition,
      targetLookAt: s.targetLookAt,
      targetFov: s.targetFov,
      isAnimating: s.isAnimating,
      clearAnimation: s.clearAnimation,
      cancelAnimation: s.cancelAnimation,
    }))
  );
  const reducedMotion = useReducedMotion();
  const animationProgress = useRef(0);
  const animationStartPosition = useRef(new THREE.Vector3());
  const animationStartLookAt = useRef(new THREE.Vector3());
  const animationStartFov = useRef(65);
  const previousCameraPosition = useRef(new THREE.Vector3());
  const cameraPositionInitialized = useRef(false);
  const currentSpeed = useRef(0);
  const idleOrbitBlocked = useRef(false);
  const orbitPath = useRef({ key: '', clear: false });

  // Vectors for movement calculations (reused to avoid allocations)
  const moveDirection = useRef(new THREE.Vector3());
  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  const manualCameraStart = useRef(new THREE.Vector3());
  const manualTargetStart = useRef(new THREE.Vector3());

  // Set up keyboard listeners for WASD/Arrow movement
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldHandleNavigationKey(e)) {
        pressedKeys.add(e.code);
        if (shouldPreventNavigationDefault(e.code)) e.preventDefault();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      releaseNavigationKey(pressedKeys, e);
    };

    // Clear keys when window loses focus
    const handleBlur = () => {
      pressedKeys.clear();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) pressedKeys.clear();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      pressedKeys.clear();
    };
  }, []);

  useFrame((_, delta) => {
    const movementDelta = clampNavigationDelta(delta);
    if (!cameraPositionInitialized.current) {
      previousCameraPosition.current.copy(camera.position);
      cameraPositionInitialized.current = true;
    }

    // Get D-pad state from mobile control store
    const { dpadDirection, dpadMode } = useMobileControlStore.getState();

    // Handle D-pad look mode (rotate camera around target)
    if (dpadDirection && dpadMode === 'look' && orbitControlsRef?.current) {
      const LOOK_SPEED = 1.5; // radians per second
      const target = orbitControlsRef.current.target;
      const offset = _lookOffset.copy(camera.position).sub(target);

      // Convert to spherical coordinates
      const radius = offset.length();
      let theta = Math.atan2(offset.x, offset.z); // azimuthal angle
      let phi = Math.acos(Math.max(-1, Math.min(1, offset.y / radius))); // polar angle

      // Apply rotation
      theta -= dpadDirection.x * LOOK_SPEED * movementDelta;
      phi += dpadDirection.y * LOOK_SPEED * movementDelta;

      // Clamp polar angle
      phi = Math.max(ORBIT_POLAR_LIMITS.min, Math.min(ORBIT_POLAR_LIMITS.max, phi));

      // Convert back to cartesian
      offset.x = radius * Math.sin(phi) * Math.sin(theta);
      offset.y = radius * Math.cos(phi);
      offset.z = radius * Math.sin(phi) * Math.cos(theta);

      camera.position.copy(target).add(offset);
      camera.lookAt(target);
    }

    // Combine keyboard and D-pad move input
    const hasDpadMoveInput = dpadDirection && dpadMode === 'move';
    const keyboardIntent = getNavigationIntent(pressedKeys);
    const hasKeyboardInput = keyboardIntent.hasMotion;
    const hasManualInput = Boolean(dpadDirection || hasKeyboardInput);
    let manualMovementApplied = false;

    // Also clear a settled preset: once manual input moves the camera, the
    // preset indicator would otherwise keep naming a view it has left.
    if (hasManualInput && (isAnimating || activePreset !== null)) {
      cancelAnimation();
    }

    // Handle WASD/Arrow key movement OR D-pad move mode
    if ((hasKeyboardInput || hasDpadMoveInput) && orbitControlsRef?.current) {
      // Get forward direction (from camera to target, but flattened on XZ plane)
      forward.current.subVectors(orbitControlsRef.current.target, camera.position);
      forward.current.y = 0;
      if (forward.current.lengthSq() < 1e-8) {
        camera.getWorldDirection(forward.current);
        forward.current.y = 0;
      }
      if (forward.current.lengthSq() < 1e-8) forward.current.set(0, 0, -1);
      forward.current.normalize();

      // Get right direction (perpendicular to forward)
      right.current.crossVectors(forward.current, camera.up).normalize();

      // Calculate movement vector
      moveDirection.current.set(0, 0, 0);

      // Forward/Backward (W/S or Up/Down arrows or D-pad Y)
      moveDirection.current.addScaledVector(forward.current, keyboardIntent.forward);

      // Left/Right strafe (A/D or Left/Right arrows or D-pad X)
      moveDirection.current.addScaledVector(right.current, keyboardIntent.strafe);

      // D-pad move input (when in move mode)
      if (hasDpadMoveInput && dpadDirection) {
        // D-pad Y: negative = up/forward, positive = down/backward
        if (dpadDirection.y < 0) {
          moveDirection.current.addScaledVector(forward.current, -dpadDirection.y);
        } else if (dpadDirection.y > 0) {
          moveDirection.current.addScaledVector(forward.current, -dpadDirection.y);
        }
        // D-pad X: negative = left, positive = right
        if (dpadDirection.x !== 0) {
          moveDirection.current.addScaledVector(right.current, dpadDirection.x);
        }
      }

      // Up/Down (Q/E for vertical movement)
      moveDirection.current.y += keyboardIntent.vertical;

      // Apply movement if there's any
      if (moveDirection.current.length() > 0) {
        // Apply sprint multiplier if shift is held
        const speedMultiplier = keyboardIntent.sprint ? SPRINT_MULTIPLIER : 1;

        // Normalize horizontal movement but keep vertical separate
        const verticalMove = moveDirection.current.y;
        moveDirection.current.y = 0;

        if (moveDirection.current.length() > 0) {
          moveDirection.current.normalize();
          moveDirection.current.multiplyScalar(MOVE_SPEED * speedMultiplier * movementDelta);
        }

        // Add vertical movement
        moveDirection.current.y = verticalMove * VERTICAL_SPEED * speedMultiplier * movementDelta;

        // Move both camera and orbit target together
        manualCameraStart.current.copy(camera.position);
        manualTargetStart.current.copy(orbitControlsRef.current.target);
        camera.position.add(moveDirection.current);
        orbitControlsRef.current.target.add(moveDirection.current);
        manualMovementApplied = true;

        // Clamp camera and target height to prevent ground clipping
        if (camera.position.y < MIN_CAMERA_HEIGHT) {
          camera.position.y = MIN_CAMERA_HEIGHT;
        }
        if (orbitControlsRef.current.target.y < MIN_TARGET_HEIGHT) {
          orbitControlsRef.current.target.y = MIN_TARGET_HEIGHT;
        }
      }
    }
    // Frame-rate independent exponential smoothing for perfectly smooth rotation
    if (orbitControlsRef?.current) {
      const cameraInside = isPositionInsideFactory(
        camera.position.x,
        camera.position.y,
        camera.position.z,
        0
      );
      const orbitTarget = orbitControlsRef.current.target;
      // The circle is fixed while turning, so it is checked only from rest,
      // and again whenever the pose it starts from has changed.
      if (currentSpeed.current === 0 && autoRotateEnabled && !hasManualInput && !cameraInside) {
        const key = [
          camera.position.x,
          camera.position.y,
          camera.position.z,
          orbitTarget.x,
          orbitTarget.z,
        ]
          .map((value) => value.toFixed(2))
          .join(',');
        if (orbitPath.current.key !== key)
          orbitPath.current = { key, clear: idleOrbitPathClear(camera.position, orbitTarget) };
      }
      const target =
        shouldIdleOrbit(
          autoRotateEnabled,
          hasManualInput,
          cameraInside,
          idleOrbitBlocked.current
        ) && orbitPath.current.clear
          ? targetSpeed
          : 0;
      // Exponential easing in and out, by time (2.5 s to ~63% of full speed).
      const alpha = 1 - Math.exp(-movementDelta / 2.5);
      // Input, the hall and a blocked orbit stop the turn at once.
      currentSpeed.current =
        hasManualInput || cameraInside || idleOrbitBlocked.current
          ? 0
          : currentSpeed.current + (target - currentSpeed.current) * alpha;
      if (currentSpeed.current < 1e-6) currentSpeed.current = 0;
      if (currentSpeed.current > 0)
        stepIdleOrbit(camera.position, orbitTarget, currentSpeed.current * movementDelta);
      orbitControlsRef.current.autoRotateSpeed = 0;
    }

    // Handle preset animation from a fixed starting pose. The prior recursive
    // lerp never followed a predictable easing curve and could stop short.
    if (isAnimating && targetPosition && targetLookAt && !hasManualInput) {
      // Reduced motion cuts straight to the destination through the same path.
      const animationDuration = reducedMotion ? 0.001 : 0.9;
      animationProgress.current += movementDelta / animationDuration;
      const t = Math.min(animationProgress.current, 1);
      const easeT = t * t * (3 - 2 * t);

      camera.position.lerpVectors(animationStartPosition.current, targetPosition, easeT);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = THREE.MathUtils.lerp(animationStartFov.current, targetFov, easeT);
        camera.updateProjectionMatrix();
      }
      if (orbitControlsRef?.current) {
        orbitControlsRef.current.target.lerpVectors(
          animationStartLookAt.current,
          targetLookAt,
          easeT
        );
      }

      if (t >= 1) {
        camera.position.copy(targetPosition);
        orbitControlsRef?.current?.target.copy(targetLookAt);
        animationProgress.current = 0;
        clearAnimation();
      }
    }

    // A released detail lens eases back where the camera stands, by time.
    // Read live: the release lands between renders, from a cutaway's cleanup.
    const lens = useCameraStore.getState();
    if (lens.lensReturning && !lens.isAnimating && camera instanceof THREE.PerspectiveCamera) {
      const gap = lens.targetFov - camera.fov;
      if (reducedMotion || Math.abs(gap) < 0.05) {
        camera.fov = lens.targetFov;
        useCameraStore.setState({ lensReturning: false });
      } else {
        camera.fov += gap * (1 - Math.exp(-movementDelta / 0.2));
      }
      camera.updateProjectionMatrix();
    }

    if (camera.position.y < MIN_CAMERA_HEIGHT) camera.position.y = MIN_CAMERA_HEIGHT;
    if (orbitControlsRef?.current && orbitControlsRef.current.target.y < MIN_TARGET_HEIGHT) {
      orbitControlsRef.current.target.y = MIN_TARGET_HEIGHT;
    }

    if (shouldResolveCameraCollisionForFrame(isAnimating, manualMovementApplied)) {
      const collisionStart = manualMovementApplied
        ? manualCameraStart.current
        : previousCameraPosition.current;
      const collision = resolveCameraCollision(
        [collisionStart.x, collisionStart.y, collisionStart.z],
        [camera.position.x, camera.position.y, camera.position.z]
      );
      camera.position.set(...collision.position);
      if (manualMovementApplied && orbitControlsRef?.current) {
        syncOrbitTargetToAcceptedTranslation(
          orbitControlsRef.current.target,
          manualTargetStart.current,
          manualCameraStart.current,
          camera.position
        );
      }
      camera.userData.lastCollision = collision.collidedWith;
      // A backstop only: the circle was checked clear before the turn began.
      // Should anything still meet it, keep the last clear pose and stop.
      if (collision.collidedWith && !manualMovementApplied && currentSpeed.current > 0) {
        idleOrbitBlocked.current = true;
        currentSpeed.current = 0;
        camera.position.copy(collisionStart);
        if (orbitControlsRef?.current) {
          orbitControlsRef.current.autoRotateSpeed = 0;
          camera.lookAt(orbitControlsRef.current.target);
        }
      }
    } else {
      camera.userData.lastCollision = null;
    }

    if (orbitControlsRef?.current && orbitControlsRef.current.target.y < MIN_TARGET_HEIGHT) {
      orbitControlsRef.current.target.y = MIN_TARGET_HEIGHT;
    }
    previousCameraPosition.current.copy(camera.position);
  });

  // A toggle (C, or a selection ending) gives a blocked idle orbit a fresh try.
  useEffect(() => {
    idleOrbitBlocked.current = false;
  }, [autoRotateEnabled]);

  // Reset animation progress when target changes
  useEffect(() => {
    if (isAnimating) {
      // A new flight is a new view, which the idle orbit may try again.
      idleOrbitBlocked.current = false;
      animationProgress.current = 0;
      animationStartPosition.current.copy(camera.position);
      if (camera instanceof THREE.PerspectiveCamera) animationStartFov.current = camera.fov;
      if (orbitControlsRef?.current) {
        animationStartLookAt.current.copy(orbitControlsRef.current.target);
      } else if (targetLookAt) {
        animationStartLookAt.current.copy(targetLookAt);
      }
    }
  }, [camera, isAnimating, orbitControlsRef, targetLookAt, targetPosition]);

  return null;
};

/**
 * Camera Bounds Tracker
 *
 * Tracks whether the camera is inside the factory, near an open dock, and
 * which site cells intersect its view. This informs controls, diagnostics,
 * quality hints, and local effects. It never hides authored world districts.
 * Throttled to every 10 frames (about 6 checks/second at 60fps).
 */
export const CameraBoundsTracker: React.FC = () => {
  const { camera } = useThree();
  const setIsCameraInside = useCameraPositionStore((state) => state.setIsCameraInside);
  const setIsCameraInDockZone = useCameraPositionStore((state) => state.setIsCameraInDockZone);
  const setVisibleCells = useCameraPositionStore((state) => state.setVisibleCells);
  const frameCountRef = useRef(0);
  const lastInsideRef = useRef(true);
  const lastInDockZoneRef = useRef(false);
  const lastVisibleCellsRef = useRef('interior');

  useFrame(() => {
    // Throttle to every 10 frames for performance
    frameCountRef.current++;
    if (frameCountRef.current % 10 !== 0) return;

    // HYSTERESIS: Use a larger buffer when already inside to prevent rapid flipping
    // effectively creating a "dead zone" at the boundary
    const hysteresisBuffer = lastInsideRef.current ? -2 : 2; // -2 expands the "inside" zone, +2 shrinks it

    const isInside = isPositionInsideFactory(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      hysteresisBuffer
    );

    const isInDockZone = isPositionInDockZone(camera.position.x, camera.position.z);
    camera.getWorldDirection(_viewDirection);
    const visibleCells = getVisibleSiteCellsForView(
      [camera.position.x, camera.position.y, camera.position.z],
      [_viewDirection.x, _viewDirection.y, _viewDirection.z]
    );
    const visibleCellsKey = visibleCells.join('|');

    // Only update store if state changed (prevents unnecessary re-renders)
    if (isInside !== lastInsideRef.current) {
      lastInsideRef.current = isInside;
      setIsCameraInside(isInside);
    }

    if (isInDockZone !== lastInDockZoneRef.current) {
      lastInDockZoneRef.current = isInDockZone;
      setIsCameraInDockZone(isInDockZone);
    }

    if (visibleCellsKey !== lastVisibleCellsRef.current) {
      lastVisibleCellsRef.current = visibleCellsKey;
      setVisibleCells(visibleCells);
    }
  });

  return null;
};

// Hook to get camera preset info for UI
export const useActivePreset = () => {
  const activePreset = useCameraStore((state) => state.activePreset);
  return activePreset !== null ? CAMERA_PRESETS[activePreset] : null;
};

// Camera preset indicator UI component
export const CameraPresetIndicator: React.FC = () => {
  const t = useT(cameraControllerMessages);
  const { isCompactLayout } = useMobileDetection();
  const activePreset = useCameraStore((state) => state.activePreset);
  const isAnimating = useCameraStore((state) => state.isAnimating);

  const journeyVisible = useUIStore((state) => state.journeyVisible);
  const onboarding = useAnnouncementsStore((state) => state.context.onboarding);

  // The camera menu and shortcuts remain available while guidance owns this slot.
  // Working if tour and delivery text have no camera readout over them.
  if (activePreset === null || isCompactLayout || journeyVisible || onboarding) return null;

  const preset = CAMERA_PRESETS[activePreset];
  if (!preset) return null;

  return (
    // The soundtrack bar and its live lyric line own the top-left slot; this
    // readout clears both at 100% and 125% UI scale, with the right sidebar clear.
    // Compact layouts own a menu.
    <div
      role="status"
      aria-label={t('cameraView')}
      className="fixed top-[11.5rem] left-4 z-40 pointer-events-none max-w-[calc(100vw-2rem)]"
    >
      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg millos-glass transition-all duration-300 motion-reduce:transition-none ${isAnimating ? 'scale-105 motion-reduce:scale-100' : ''}`}
      >
        {/* Preset number badge */}
        <div className="w-6 h-6 rounded-md bg-cyan-600 flex items-center justify-center">
          <span className="text-white text-sm font-bold">{activePreset + 1}</span>
        </div>
        {/* The view's name, with no caption beside it (D14) */}
        <span className="text-white text-xs font-semibold">
          {t('presetName', { name: preset.name })}
        </span>
        {/* Animating indicator */}
        {isAnimating && (
          <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse motion-reduce:animate-none ml-1" />
        )}
      </div>
      {/* Keyboard hint */}
      <div className="flex justify-end gap-1 mt-1 opacity-50">
        {CAMERA_PRESETS.map((_, i) => (
          <div
            key={i}
            className={`w-4 h-4 rounded text-[9px] font-mono flex items-center justify-center transition-colors motion-reduce:transition-none ${
              i === activePreset ? 'bg-cyan-700 text-white' : 'bg-slate-800 text-white/70'
            }`}
          >
            {i + 1}
          </div>
        ))}
        <div className="w-4 h-4 rounded text-[9px] font-mono flex items-center justify-center bg-slate-800 text-white/70 ml-1">
          0
        </div>
      </div>
    </div>
  );
};
